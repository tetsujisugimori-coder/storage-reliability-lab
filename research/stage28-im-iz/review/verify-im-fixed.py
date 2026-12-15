"""Verify Stage 27 delivery and independently reconstruct the IA fixed tree."""

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
import hashlib
import io
import json
from pathlib import Path, PurePosixPath
import subprocess
import tarfile
import uuid
from zipfile import ZipFile


REVIEW = Path(__file__).resolve().parent
ROOT = REVIEW.parent
SRL = "repos/tetsujisugimori-coder/storage-reliability-lab"
MEMO = "repos/tetsujisugimori-coder/memo"
HEAD = "796e73346af9f37821eec52811cff46924d151de"
TREE = "4d3cb5c09b03127db97e38686353b78b6b1994a4"
BASE = "54678960d50272e5b5181485c37e395322ede8eb"
BASE_TREE = "ba09930810486af182dc9885d20841c44a31fc45"
MEMO_BASE = "bc9bda19fdcb74c0ab17ecf11f1e1f0c43c02e67"
MEMO_BASE_TREE = "231f24456cdfcb8d87c6e0f456ec94dcaa196666"
IA = "238edf8fbab0ea3d59dc89ed38eb3f72cce11115"
IA_TREE = "d9cdbf4285697f4083b69ba73b9d346089a3b4ad"
PREFIX = "research/stage27-hy-il/"


def stamp():
    return datetime.now(timezone.utc).isoformat()


def sha(data):
    return hashlib.sha256(data).hexdigest()


def github(endpoint):
    return subprocess.check_output(["gh", "api", endpoint])


def inventory(text):
    return {name: sha_value for sha_value, name in (line.split("  ", 1) for line in text.splitlines() if line)}


def archive_files(data):
    with tarfile.open(fileobj=io.BytesIO(data)) as archive:
        return {PurePosixPath(*PurePosixPath(entry.name).parts[1:]).as_posix(): archive.extractfile(entry).read()
                for entry in archive.getmembers() if entry.isfile()}


def audit_ia(run, published):
    workspace = run / "ia-base"
    workspace.mkdir()
    source = (ROOT / "memo-fr-gf").resolve(strict=True)
    git = ["git", "-c", "safe.directory=" + source.as_posix(), "-c", "safe.directory=" + workspace.as_posix(),
           "-c", "core.autocrlf=false", "-C", str(workspace)]

    def call(*args):
        return subprocess.check_output(git + list(args), stderr=subprocess.STDOUT)

    call("init", "--quiet")
    call("fetch", "--no-tags", str(source), MEMO_BASE)
    call("checkout", "--quiet", "--detach", MEMO_BASE)
    assert call("rev-parse", "HEAD", "HEAD^{tree}").decode().split() == [MEMO_BASE, MEMO_BASE_TREE]
    bundle = published / "IA-Memo-Candidate.bundle"
    verify = call("bundle", "verify", str(bundle))
    (run / "bundle-verify.txt").write_bytes(verify)
    advertised = call("bundle", "list-heads", str(bundle)).decode().splitlines()
    assert len(advertised) == 1
    commit, ref = advertised[0].split()
    assert commit == IA
    call("fetch", "--no-tags", str(bundle), ref + ":refs/heads/independent-ia")
    assert call("rev-parse", "independent-ia", "independent-ia^{tree}", "independent-ia^").decode().split() == [IA, IA_TREE, MEMO_BASE]
    patch = published / "IA-OAuth-Example.patch"
    call("apply", "--check", "--index", str(patch))
    call("apply", "--index", str(patch))
    reconstructed = call("write-tree").decode().strip()
    assert reconstructed == IA_TREE
    changes = call("diff", "--cached", "--name-only").decode().splitlines()
    assert changes == ["mcp-http-oauth.config.example.json", "mcp-http-oauth.test.js", "memo-nexus-launcher.test.js"]
    return {"preferredMemoBase": MEMO_BASE, "preferredMemoBaseTree": MEMO_BASE_TREE, "bundleCommit": IA,
            "bundleTree": IA_TREE, "bundleSha256": sha(bundle.read_bytes()), "patchSha256": sha(patch.read_bytes()),
            "reconstructedTree": reconstructed, "changedFiles": changes, "status": "PASS"}


def main():
    run = REVIEW / ("IM-fixed-" + uuid.uuid4().hex[:9])
    run.mkdir(exist_ok=False)
    report = {"schema": "SRL28-IM-FIXED-INDEPENDENT/1", "reviewer": "/root/review26", "id": run.name,
              "host": "Galleria / Windows Codex Local", "started": stamp(), "status": "FAIL"}
    routes = {
        "pr": SRL + "/pulls/40", "commit": SRL + "/git/commits/" + HEAD,
        "priorPr": SRL + "/pulls/39", "priorCommit": SRL + "/git/commits/" + BASE,
        "approval": SRL + "/issues/comments/7748270941", "priorApproval": SRL + "/issues/comments/7738978656",
        "memoPr": MEMO + "/pulls/491", "memoCommit": MEMO + "/git/commits/" + MEMO_BASE,
        "tar": SRL + "/tarball/" + HEAD,
    }
    try:
        with ThreadPoolExecutor(max_workers=6) as pool:
            data = dict(zip(routes, pool.map(github, routes.values())))
        api = {name: json.loads(body) for name, body in data.items() if name != "tar"}
        for key, fixed in (("pr", HEAD), ("priorPr", BASE), ("memoPr", MEMO_BASE)):
            assert api[key]["draft"] and api[key]["state"] == "open" and api[key]["head"]["sha"] == fixed
        for key, fixed in (("commit", TREE), ("priorCommit", BASE_TREE), ("memoCommit", MEMO_BASE_TREE)):
            assert api[key]["tree"]["sha"] == fixed
        assert api["pr"]["base"]["sha"] == BASE and [p["sha"] for p in api["commit"]["parents"]] == [BASE]
        assert api["approval"]["id"] == 7748270941 and HEAD in api["approval"]["body"] and TREE in api["approval"]["body"]
        assert api["priorApproval"]["id"] == 7738978656 and BASE in api["priorApproval"]["body"]
        report.update(srlHead=HEAD, srlTree=TREE, baseHead=BASE, baseTree=BASE_TREE,
                      approvalComment=7748270941, previousApprovalComment=7738978656,
                      approvalBodySha256=sha(api["approval"]["body"].encode()),
                      previousApprovalBodySha256=sha(api["priorApproval"]["body"].encode()),
                      gitHubTarSha256=sha(data["tar"]), gitHubTarBytes=len(data["tar"]))
        (run / "fixed-srl27.tar.gz").write_bytes(data["tar"])
        files = archive_files(data["tar"])
        published = ROOT / "stage27-delivery"
        submission = json.loads((published / "SRL27-Submission-Receipt.json").read_bytes())
        final = json.loads((published / submission["fixedIndependentReceipt"]).read_bytes())
        assert submission["candidate"]["head"] == HEAD and submission["candidate"]["tree"] == TREE
        assert submission["candidate"]["base"] == BASE and submission["candidate"]["draft"]
        assert submission["memoCandidate"]["head"] == IA and submission["memoCandidate"]["tree"] == IA_TREE
        assert final["head"] == HEAD and final["tree"] == TREE and final["matched"] == final["total"] == 17
        assert all(sha(files[i["path"]]) == i["sha256"] for i in final["checks"])
        report["previousIndependentFixedEntriesMatched"] = len(final["checks"])
        manifest = inventory((published / "SHA256SUMS.txt").read_text(encoding="utf-8-sig"))
        assert len(manifest) == 16
        assert all(sha((published / name).read_bytes()) == expected for name, expected in manifest.items())
        report["externalChecksumsMatched"] = len(manifest)
        package = (published / submission["windowsZip"]["name"]).read_bytes()
        assert len(package) == submission["windowsZip"]["bytes"] and sha(package) == submission["windowsZip"]["sha256"]
        with ZipFile(io.BytesIO(package)) as z:
            inventory_size = len(z.namelist())
            assert z.testzip() is None and inventory_size == len(set(z.namelist())) == 53
            contents = inventory(z.read("KIT-SHA256SUMS.txt").decode())
            assert len(contents) == 52 and set(contents) == set(z.namelist()) - {"KIT-SHA256SUMS.txt"}
            assert all(sha(z.read(name)) == expected for name, expected in contents.items())
            differences = []
            for name in contents:
                reference = files.get(PREFIX + name)
                actual = z.read(name)
                if reference != actual:
                    differences.append({"name": name, "hasGitHubReference": reference is not None,
                                        "onlyCrLfDifference": reference is not None and
                                        reference.replace(b"\r\n", b"\n") == actual.replace(b"\r\n", b"\n")})
            assert z.read("ia/IA-OAuth-Example.patch") == (published / "IA-OAuth-Example.patch").read_bytes()
        report.update(windowZipSHA256=sha(package), windowZipCrc=inventory_size, windowZipManifestMatched=len(contents),
                      windowZipEntriesExactAgainstGit=len(contents)-len(differences), windowZipChangesAgainstGit=differences)
        report["iaVerification"] = audit_ia(run, published)
        report["status"] = "PASS" if not differences else "PARTIAL"
        return 0 if report["status"] == "PASS" else 1
    finally:
        report["finished"] = stamp()
        data = json.dumps(report, indent=2) + "\n"
        (run / "receipt.json").write_text(data, encoding="utf-8")
        if "iaVerification" in report:
            with (REVIEW / "IM-Fixed-Independent.json").open("x", encoding="utf-8") as out:
                out.write(data)
        print(data, flush=True)


if __name__ == "__main__":
    raise SystemExit(main())
