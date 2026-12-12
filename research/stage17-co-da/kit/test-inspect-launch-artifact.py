"""Windows synthetic controls for the launch metadata inventory."""

from datetime import datetime, timedelta, timezone
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


HERE = Path(__file__).resolve().parent
CLI = HERE / "inspect-launch-artifact.py"


class InventoryControls(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory(prefix="co-synthetic-", dir=HERE)
        self.addCleanup(self.directory.cleanup)
        self.root = Path(self.directory.name)
        self.artifact = self.root / "startup.url"
        self.artifact.write_bytes(
            b"[InternetShortcut]\r\n"
            b"URL=https://synthetic-user:synthetic-pass@example.invalid:444/private?q=hidden\r\n"
        )
        self.approval = self.root / "approval.json"
        now = datetime.now(timezone.utc)
        self.record = {
            "format": "SRL17-CO-LAUNCH-INVENTORY/1",
            "operation": "read-static-launch-metadata",
            "approvalId": "SRL17-CO-SYNTHETIC-CONTROL",
            "artifactPath": str(self.artifact),
            "issuedAt": (now - timedelta(seconds=5)).isoformat(),
            "expiresAt": (now + timedelta(minutes=5)).isoformat(),
            "expectedSha256": hashlib.sha256(self.artifact.read_bytes()).hexdigest(),
        }

    def run_tool(self, *, write_approval=True):
        if write_approval:
            self.approval.write_text(json.dumps(self.record), encoding="utf-8")
        run = subprocess.run(
            [sys.executable, str(CLI), "--approval", str(self.approval)],
            check=False, capture_output=True, text=True, timeout=10,
        )
        self.assertEqual(run.stderr, "")
        return run.returncode, json.loads(run.stdout)

    def assert_refused(self, reason, *, write_approval=True):
        status, report = self.run_tool(write_approval=write_approval)
        self.assertEqual(status, 2)
        self.assertEqual(report, {"status": "HOLD", "reason": reason})

    def test_url_redacts_payload_and_keeps_source_unchanged(self):
        baseline = self.artifact.read_bytes()
        status, report = self.run_tool()
        self.assertEqual(status, 0)
        self.assertEqual(report["sha256"], self.record["expectedSha256"])
        self.assertEqual(report["originCandidates"], ["https://example.invalid:444"])
        self.assertEqual(report["effectiveActiveProfile"], "UNKNOWN")
        self.assertEqual(report["effectiveStores"], "UNKNOWN")
        self.assertTrue(report["approvedDigestBound"])
        for protected in ("synthetic-user", "synthetic-pass", "/private", "hidden", str(self.artifact)):
            self.assertNotIn(protected, str(report))
        self.assertEqual(self.artifact.read_bytes(), baseline)

    def test_script_is_not_executed(self):
        startup = self.root / "synthetic.cmd"
        marker = self.root / "would-run.txt"
        startup.write_text(
            '@echo off\n'
            f'echo WOULD RUN > "{marker}"\n'
            'msedge.exe --user-data-dir=secret --profile-directory=secret http://127.0.0.1:5500/private\n',
            encoding="utf-8",
        )
        self.record["artifactPath"] = str(startup)
        self.record.pop("expectedSha256")
        status, report = self.run_tool()
        self.assertEqual(status, 0)
        self.assertEqual(report["originCandidates"], ["http://127.0.0.1:5500"])
        self.assertEqual(report["browserReferences"], ["Edge"])
        self.assertTrue(report["userDataDirFlagReferenced"])
        self.assertTrue(report["profileDirFlagReferenced"])
        self.assertFalse(report["approvedDigestBound"])
        self.assertFalse(marker.exists())

    def test_native_shell_link_is_read_without_resolving_target(self):
        link = self.root / "synthetic.lnk"
        run = subprocess.run([
            "powershell.exe", "-NoProfile", "-NonInteractive", "-Command",
            "$factory=New-Object -ComObject WScript.Shell;"
            "$link=$factory.CreateShortcut($env:SRL17_CO_TEST_LINK);"
            "$link.TargetPath=$env:SystemRoot+'\\System32\\notepad.exe';"
            "$link.Arguments='https://example.invalid:443/missing --profile-directory=secret';"
            "$link.Save()",
        ], env={**os.environ, "SRL17_CO_TEST_LINK": str(link)}, check=False,
            capture_output=True, text=True, timeout=15)
        self.assertEqual(run.returncode, 0, run.stderr)
        self.record["artifactPath"] = str(link)
        self.record["expectedSha256"] = hashlib.sha256(link.read_bytes()).hexdigest()
        status, report = self.run_tool()
        self.assertEqual(status, 0)
        self.assertEqual(report["originCandidates"], ["https://example.invalid"])
        self.assertTrue(report["profileDirFlagReferenced"])

    def test_expired_approval(self):
        self.record["expiresAt"] = self.record["issuedAt"]
        self.assert_refused("APPROVAL_OUTSIDE_VALID_TIME")

    def test_digest_mismatch_after_file_replaced(self):
        self.artifact.write_bytes(self.artifact.read_bytes() + b";changed")
        self.assert_refused("APPROVED_ARTIFACT_DIGEST_MISMATCH")

    def test_unapproved_operation(self):
        self.record["operation"] = "launch"
        self.assert_refused("APPROVAL_OPERATION_INVALID")

    def test_duplicate_approval_field(self):
        duplicate = json.dumps(self.record)[:-1] + ', "approvalId": "other"}'
        self.approval.write_text(duplicate, encoding="utf-8")
        self.assert_refused("DUPLICATE_APPROVAL_FIELD", write_approval=False)

    def test_other_file_extension(self):
        self.record["artifactPath"] = str(self.root / "unknown.bin")
        self.assert_refused("LAUNCH_ARTIFACT_EXTENSION_UNSUPPORTED")

    def test_noncanonical_path(self):
        self.record["artifactPath"] = str(self.root) + "\\..\\startup.url"
        self.assert_refused("NONCANONICAL_PATH")

    def test_hard_link_is_refused(self):
        alias = self.root / "alias.url"
        os.link(self.artifact, alias)
        self.record["artifactPath"] = str(alias)
        self.assert_refused("HARD_LINK_REFUSED")

    def test_open_writer_prevents_reading(self):
        with self.artifact.open("ab"):
            self.assert_refused("READ_HANDLE_UNAVAILABLE")


if __name__ == "__main__":
    runner = unittest.TextTestRunner(stream=sys.stdout, verbosity=2)
    unittest.main(testRunner=runner)
