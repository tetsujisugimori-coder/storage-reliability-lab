#!/usr/bin/env python3
"""Compare application write sizes over isolated loopback HTTP."""

import argparse
from collections import Counter
from contextlib import contextmanager
from datetime import datetime, timezone
import hashlib
import http.client
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from importlib.metadata import PackageNotFoundError, version
import itertools
import json
from pathlib import Path
import platform
import random
import sys
import threading
from time import perf_counter_ns
from urllib.parse import urlsplit


WRITE_KIB = (None, 4, 8, 16, 32, 64, 128, 256)
RESOURCE_KIB = (8, 96, 768)
SEED = 1902
SCRIPT = b"""const startedMs = performance.now();
const action = document.getElementById('fixture-action');
action.addEventListener('click', () => {
  document.getElementById('fixture-result').textContent = 'fixture clicked';
});
action.disabled = false;
window.fixtureTiming = { startedMs, enabledMs: performance.now() };
"""


def elapsed_ms(start):
    return round((perf_counter_ns() - start) / 1_000_000, 3)


def fixture(size):
    # The filler is a JS comment so the exact same bytes can serve both clients.
    return SCRIPT + b"//" + b"X" * (size - len(SCRIPT) - 3) + b"\n"


def fixture_page(case_id):
    return f"""<!doctype html><html lang='en'><meta charset='utf-8'>
<title>Loopback transfer fixture</title><main>
<button id='fixture-action' type='button' disabled>Run fixture action</button>
<output id='fixture-result'>waiting</output></main>
<script src='/resource/{case_id}.js'></script></html>""".encode()


def build_cases(repeats):
    combinations = list(itertools.product(RESOURCE_KIB, WRITE_KIB))
    randomizer = random.Random(SEED)
    result = []
    for repeat in range(1, repeats + 1):
        randomizer.shuffle(combinations)
        for size, unit in combinations:
            result.append({"resource_kib": size, "write_kib": unit, "repeat": repeat})
    return result


class FixtureHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, _format, *_args):
        pass

    def do_GET(self):
        request_started = perf_counter_ns()
        path = urlsplit(self.path).path
        kind, separator, requested = path.removeprefix("/").partition("/")
        case_id = requested.removesuffix(".js")
        case = self.server.cases.get(case_id)
        if not separator or case is None or kind not in ("page", "resource"):
            self.send_error(404)
            return

        is_script = kind == "resource"
        body = fixture(case["resource_kib"] * 1024) if is_script else fixture_page(case_id)
        unit = case["write_kib"]
        unit_bytes = unit * 1024 if is_script and unit is not None else len(body)
        sent_body = body
        if is_script and case.get("fault") == "truncated":
            sent_body = body[:-64]
        elif is_script and case.get("fault") == "changed-byte":
            sent_body = body[:-2] + b"Y\n"
        self.send_response(200)
        self.send_header("Content-Type", "application/javascript" if is_script else "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Connection", "close")
        self.end_headers()
        self.close_connection = True
        headers_written_ms = elapsed_ms(request_started)
        calls = []
        error = None
        try:
            for offset in range(0, len(sent_body), unit_bytes):
                data = sent_body[offset:offset + unit_bytes]
                self.wfile.write(data)
                calls.append(len(data))
        except OSError as exc:
            error = str(exc)
        finally:
            if is_script:
                self.server.record(case_id, {
                    "headers_written_ms": headers_written_ms,
                    "body_write_calls": len(calls),
                    "application_write_size_counts_bytes": dict(Counter(calls)),
                    "body_bytes_written": sum(calls),
                    "server_writes_finished_ms": elapsed_ms(request_started),
                    "error": error,
                })


class FixtureServer(ThreadingHTTPServer):
    def __init__(self):
        super().__init__(("127.0.0.1", 0), FixtureHandler)
        self.cases = {}
        self.write_records = {}
        self.record_ready = threading.Condition()

    def record(self, case_id, record):
        with self.record_ready:
            self.write_records[case_id] = record
            self.record_ready.notify_all()

    def observation(self, case_id):
        with self.record_ready:
            self.record_ready.wait_for(lambda: case_id in self.write_records, timeout=2)
            return self.write_records.get(case_id)


@contextmanager
def serve():
    with FixtureServer() as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield server
        finally:
            server.shutdown()
            thread.join()


def compare_bytes(body, status, content_length, transfer_encoding, expected):
    digest = hashlib.sha256(body).hexdigest()
    expected_digest = hashlib.sha256(expected).hexdigest()
    return {
        "status": status,
        "content_length": content_length,
        "transfer_encoding": transfer_encoding,
        "bytes_received": len(body),
        "expected_bytes": len(expected),
        "sha256": digest,
        "expected_sha256": expected_digest,
        "matches_expected": status == 200 and content_length == str(len(expected))
        and transfer_encoding is None and len(body) == len(expected) and digest == expected_digest,
    }


def server_sent_expected_writes(observation, case):
    size = case["resource_kib"] * 1024
    sent_size = size - 64 if case.get("fault") == "truncated" else size
    unit = case["write_kib"]
    unit_bytes = unit * 1024 if unit is not None else size
    full_writes, remainder = divmod(sent_size, unit_bytes)
    size_counts = {unit_bytes: full_writes} if full_writes else {}
    if remainder:
        size_counts[remainder] = 1
    return (observation is not None and observation["error"] is None
            and observation["body_bytes_written"] == sent_size
            and observation["body_write_calls"] == sum(size_counts.values())
            and observation["application_write_size_counts_bytes"] == size_counts)


def http_case(server, case_id, case):
    server.cases[case_id] = case
    expected = fixture(case["resource_kib"] * 1024)
    start = perf_counter_ns()
    connection = http.client.HTTPConnection(*server.server_address, timeout=5)
    incomplete = False
    try:
        connection.request("GET", f"/resource/{case_id}.js")
        response = connection.getresponse()
        headers_ms = elapsed_ms(start)
        first_byte = response.read(1)
        first_byte_ms = elapsed_ms(start) if first_byte else None
        try:
            body = first_byte + response.read()
        except http.client.IncompleteRead as exc:
            incomplete = True
            body = first_byte + exc.partial
        received_ms = elapsed_ms(start)
        result = compare_bytes(body, response.status, response.headers.get("Content-Length"),
                               response.headers.get("Transfer-Encoding"), expected)
    finally:
        connection.close()
    observation = server.observation(case_id)
    expected_complete = case.get("fault") != "truncated"
    expected_match = "fault" not in case
    length_matches = len(body) == len(expected)
    writes_ok = server_sent_expected_writes(observation, case)
    result.update(case)
    result.update({
        "received_headers_ms": headers_ms,
        "received_first_body_byte_ms": first_byte_ms,
        "body_read_finished_ms": received_ms,
        "client_reported_incomplete": incomplete,
        "received_expected_length": length_matches,
        "server": observation,
        "server_sent_expected_writes": writes_ok,
        "pass": (result["matches_expected"] is expected_match and incomplete is not expected_complete
                 and length_matches is expected_complete and writes_ok),
    })
    return result


def browser_case(server, page, case_id, case):
    server.cases[case_id] = case
    origin = f"http://127.0.0.1:{server.server_port}"
    script_url = f"{origin}/resource/{case_id}.js"
    start = perf_counter_ns()
    with page.expect_response(lambda response: response.url == script_url) as script:
        page.goto(f"{origin}/page/{case_id}", wait_until="domcontentloaded")
    action = page.get_by_role("button", name="Run fixture action", exact=True)
    page.wait_for_function("() => window.fixtureTiming && !document.querySelector('button').disabled")
    observed_ready_ms = elapsed_ms(start)
    action.click()
    action_verified = page.locator("#fixture-result").inner_text() == "fixture clicked"
    timing = page.evaluate("""url => {
        const resource = performance.getEntriesByName(url)[0];
        return { ...window.fixtureTiming, resourceStartMs: resource.startTime,
          responseStartMs: resource.responseStart, responseEndMs: resource.responseEnd };
    }""", script_url)
    response = script.value
    result = compare_bytes(response.body(), response.status, response.headers.get("content-length"),
                           response.headers.get("transfer-encoding"), fixture(case["resource_kib"] * 1024))
    observation = server.observation(case_id)
    writes_ok = server_sent_expected_writes(observation, case)
    result.update(case)
    result.update({
        "page_timing_ms": timing,
        "host_ready_observed_ms": observed_ready_ms,
        "headless_button_action_verified": action_verified,
        "server": observation,
        "server_sent_expected_writes": writes_ok,
        "pass": result["matches_expected"] and action_verified and writes_ok,
    })
    return result


def browser_checks(server, engine, cases, executable):
    rows = []
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        return {"status": "NOT_TESTED", "reason": "Python Playwright package unavailable", "rows": rows}

    browser_version = None
    try:
        with sync_playwright() as playwright:
            browser_type = getattr(playwright, engine)
            options = {"headless": True, "timeout": 6000}
            if engine == "chromium":
                options["chromium_sandbox"] = True
                if executable:
                    options["executable_path"] = executable
            with browser_type.launch(**options) as browser:
                browser_version = browser.version
                with browser.new_context() as context:
                    page = context.new_page()
                    page.set_default_timeout(6000)
                    page.set_default_navigation_timeout(6000)
                    for index, case in enumerate(cases):
                        rows.append(browser_case(server, page, f"{engine}-{index}", case))
    except Exception as exc:
        return {"status": "FAIL" if browser_version is not None else "NOT_TESTED",
                "reason": str(exc).split("\n")[0], "version": browser_version, "rows": rows}
    return {"status": "PASS" if all(row["pass"] for row in rows) else "FAIL",
            "version": browser_version, "rows": rows}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", required=True, type=Path, help="Fresh JSON output path")
    parser.add_argument("--repeats", type=int, default=5, choices=range(1, 11), metavar="1-10")
    parser.add_argument("--engine", action="append", choices=("chromium", "webkit"), default=[])
    parser.add_argument("--chromium-executable", help="Optional local Chromium executable")
    args = parser.parse_args()
    if args.output.exists():
        parser.error("The output already exists. Choose a fresh path.")

    started_at = datetime.now(timezone.utc).isoformat()
    cases = build_cases(args.repeats)
    with serve() as server:
        http_rows = [http_case(server, f"http-{index}", case) for index, case in enumerate(cases)]
        faults = [http_case(server, f"http-{fault}", {"resource_kib": 96, "write_kib": 32, "fault": fault})
                  for fault in ("truncated", "changed-byte")]
        browser = {engine: browser_checks(server, engine, build_cases(1), args.chromium_executable)
                   for engine in dict.fromkeys(args.engine)}

    try:
        playwright_version = version("playwright")
    except PackageNotFoundError:
        playwright_version = None

    report = {
        "scope": "Synthetic loopback HTTP/1.1 with Content-Length. Body writes are application calls.",
        "build_sha256": hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
        "started_at": started_at,
        "finished_at": datetime.now(timezone.utc).isoformat(),
        "environment": {"platform": platform.platform(), "python": platform.python_version(),
                        "playwright": playwright_version},
        "seed": SEED,
        "resource_kib": RESOURCE_KIB,
        "application_write_kib_none_is_single": WRITE_KIB,
        "http_pass": sum(row["pass"] for row in http_rows),
        "http_total": len(http_rows),
        "http_rows": http_rows,
        "http_faults": faults,
        "browser": browser,
    }
    with args.output.open("x", encoding="utf-8") as output:
        json.dump(report, output, ensure_ascii=False, indent=2)
        output.write("\n")
    faults_detected = sum(row["pass"] for row in faults)
    print(f"HTTP checks: {report['http_pass']}/{report['http_total']}; faults detected: {faults_detected}/{len(faults)}")
    for engine, evidence in browser.items():
        print(f"{engine}: {evidence['status']} ({len(evidence['rows'])} completed rows)")
    return int(report["http_pass"] != report["http_total"] or faults_detected != len(faults)
               or any(evidence["status"] == "FAIL" for evidence in browser.values()))


if __name__ == "__main__":
    sys.exit(main())
