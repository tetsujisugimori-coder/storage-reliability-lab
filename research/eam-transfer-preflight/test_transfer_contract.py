from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from copy import deepcopy
from hashlib import sha256
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
from tempfile import TemporaryDirectory
from threading import Barrier, Event
import unittest

from preflight import ROLES, STATES
from synthetic_authority import DRIVE_FIELDS, SyntheticAuthority
from transfer_contract import Hold, TransferClient, digest, encode, reconcile


PAYLOAD = b"Generated EAM transfer fixture.\n"
NOW = 2_000_000_000


class TransferContractTests(unittest.TestCase):
    def setUp(self):
        sandbox = TemporaryDirectory(prefix="srl48-", dir=Path.cwd())
        self.addCleanup(sandbox.cleanup)
        self.root = Path(sandbox.name)
        self.durable_db = self.root / "central.sqlite"
        self.journal = self.root / "intent.sqlite"
        self.plan = {
            "registry": "fixture-registry", "epoch": "fixture-epoch", "trial": "fixture-current",
            "transfer": "fixture-transfer", "evidence": "fixture-item", "size": len(PAYLOAD),
            "sha256": sha256(PAYLOAD).hexdigest(), "provenance": "fixture-lineage", "revision": 2,
            "delivery_digest": digest("fixture-delivery-2"), "source_copy": "fixture-original",
            "source_location": "fixture-origin", "destination_copy": "fixture-replica",
            "destination_location": "fixture-custody", "origin_trial": "fixture-past",
            "origin_revision": 1, "object_id": "fixture-drive-object", "drive_revision": "fixture-drive-version",
            "drive_folder": "fixture-folder", "create_request": "fixture-provider-request",
            "recognition": "fixture-retention-policy", "retain_until": NOW + 10_000,
            "custody_subject": "subject-copier", "source_evidence": "fixture-source-ref",
        }
        self.api = SyntheticAuthority.provision(self.durable_db, self.plan, PAYLOAD, NOW + 1000, "fixture-adoption")
        self.api.clock = lambda: NOW
        for role in [*ROLES.values(), "auditor"]:
            self.grant(role)
        self.observe("stored", "copier", NOW - 300)
        self.observe("received", "receiver", NOW - 200)
        restore_dir = self.root / "empty-restore"
        restore_dir.mkdir()
        self.assertEqual(list(restore_dir.iterdir()), [])
        restored = restore_dir / "restored.bin"
        with restored.open("xb") as output:
            output.write(PAYLOAD)
        self.observe("restored", "restorer", NOW - 100, payload=restored.read_bytes())
        self.commands = []
        self.results = []

    def update(self, sql, params=()):
        with closing(sqlite3.connect(self.durable_db)) as db, db:
            db.execute(sql, params)

    @staticmethod
    def credential(role):
        return f"fixture-credential-for-{role}"

    def grant(self, role, *, subject=None, expires=NOW + 1000, trial=None):
        credential = self.credential(role)
        self.update("INSERT OR REPLACE INTO qualifications VALUES (?,?,?,?,?,?,0,1)",
                    (sha256(credential.encode()).hexdigest(), f"fixture-grant-{role}",
                     subject or f"subject-{role}", role, trial or self.plan["trial"], expires))

    def observe(self, kind, role, at, *, payload=PAYLOAD, **overrides):
        detail = {key: self.plan[key] for key in DRIVE_FIELDS}
        detail.update(method="SYNTHETIC_PINNED", subject=f"subject-{role}", reference=f"fixture-{kind}-ref",
                      observed_at=at, was_empty=True, readback=True)
        if kind in {"received", "restored"}:
            detail["derived_from"] = "fixture-stored-ref" if kind == "received" else "fixture-received-ref"
        detail.update(overrides)
        self.update("INSERT OR REPLACE INTO observations VALUES (?,?,?)", (kind, encode(detail), payload))

    def command(self, state, **overrides):
        previous = self.results[-1]["receipt"] if self.results else None
        command = {
            "request": f"fixture-request-{state}", "state": state,
            "previous_request": previous["request"] if previous else None,
            "previous_receipt": digest(previous) if previous else None,
            "expected_generation": previous["generation"] if previous else 3,
            "plan": deepcopy(self.plan),
        }
        command.update(overrides)
        return command

    def history(self):
        return self.api.readback(self.credential("auditor"))

    def advance(self, count, *, api=None):
        for state in STATES[len(self.results):count]:
            command = self.command(state)
            result = (api or self.api).execute(command, self.credential(ROLES[state]))
            self.commands.append(command)
            self.results.append(result)

    def test_reuse_existing_revision_while_old_stays_active(self):
        client = TransferClient(self.api, self.journal)
        for state in STATES[:4]:
            command = self.command(state)
            self.commands.append(command)
            self.results.append(client.advance(command, self.credential(ROLES[state])))
        with self.assertRaisesRegex(Hold, "SOURCE_MUST_STAY_ACTIVE"):
            client.advance(self.command("ACTIVATED"), self.credential("supervisor"))
        readback = self.history()
        self.assertEqual(readback["source_state"], "ACTIVE")
        self.assertEqual(readback["destination_state"], "RESTORED")
        self.assertEqual(readback["checkpoint"]["generation"], 7)
        self.assertEqual(readback["history"][1]["attestation"]["observed_at"], NOW - 300)
        self.assertEqual(readback["history"][1]["issued_at"], NOW)

    def test_all_five_only_in_separate_activation_ledger(self):
        self.update("UPDATE control SET keep_source_active=0")
        self.advance(5)
        readback = self.history()
        self.assertEqual((readback["source_state"], readback["destination_state"]), ("RETAINED", "ACTIVE"))
        lookups = {c["request"]: self.api.lookup(c, self.credential("auditor")) for c in self.commands}
        self.assertEqual(reconcile(self.commands, readback["history"], lookups), dict.fromkeys(STATES, "MATCHED"))

    def test_expired_and_missing_approval(self):
        command = self.command("REQUESTED")
        self.update("UPDATE control SET expires=?", (NOW,))
        with self.assertRaisesRegex(Hold, "DELIVERY_EXPIRED"):
            self.api.execute(command, self.credential("custodian"))
        self.update("UPDATE control SET expires=?, adoption_ref=NULL", (NOW + 30,))
        with self.assertRaisesRegex(Hold, "CUSTODY_OR_ADOPTION_UNCONFIRMED"):
            self.api.execute(command, self.credential("custodian"))
        self.assertEqual(self.history()["history"], [])

    def test_old_trial_wrong_role_and_revocation(self):
        command = self.command("REQUESTED")
        with self.assertRaisesRegex(Hold, "QUALIFICATION_DENIED"):
            self.api.execute(command, self.credential("copier"))
        with self.assertRaisesRegex(Hold, "QUALIFICATION_DENIED"):
            self.api.lookup(command, "unknown")
        self.grant("custodian", trial=self.plan["origin_trial"])
        with self.assertRaisesRegex(Hold, "QUALIFICATION_DENIED"):
            self.api.execute(command, self.credential("custodian"))
        self.grant("custodian")
        self.update("UPDATE qualifications SET revoked=1 WHERE role='custodian'")
        with self.assertRaisesRegex(Hold, "QUALIFICATION_DENIED"):
            self.api.execute(command, self.credential("custodian"))
        self.assertEqual(self.history()["history"], [])

    def test_expiry_rechecked_after_evidence_validation(self):
        self.grant("custodian", expires=NOW + 1)
        self.api.clock = iter((NOW, NOW + 1)).__next__
        with self.assertRaisesRegex(Hold, "QUALIFICATION_DENIED"):
            self.api.execute(self.command("REQUESTED"), self.credential("custodian"))
        self.api.clock = lambda: NOW
        self.assertEqual(self.history()["history"], [])

    def test_delivery_expiry_after_sql_statements_rolls_back_receipt(self):
        command = self.command("REQUESTED")
        self.update("UPDATE control SET expires=?", (NOW + 1,))
        self.api.clock = iter((NOW, NOW, NOW + 1)).__next__
        with self.assertRaisesRegex(Hold, "DELIVERY_EXPIRED"):
            self.api.execute(command, self.credential("custodian"))
        self.api.clock = lambda: NOW
        self.assertEqual(self.history()["checkpoint"]["generation"], 3)
        self.assertEqual(self.api.lookup(command, self.credential("auditor")), {"status": "UNKNOWN"})

    def test_hold_committed_by_other_writer_before_transition(self):
        waiting = Event()

        def submit():
            waiting.set()
            return self.api.execute(self.command("REQUESTED"), self.credential("custodian"))

        with ThreadPoolExecutor(1) as pool, closing(sqlite3.connect(self.durable_db)) as db:
            db.execute("BEGIN IMMEDIATE")
            db.execute("UPDATE control SET held=1")
            task = pool.submit(submit)
            self.assertTrue(waiting.wait(2))
            db.commit()
            with self.assertRaisesRegex(Hold, "CENTRAL_HOLD"):
                task.result()
        self.assertEqual(self.history()["history"], [])

    def test_revocation_and_revision_after_prior_confirmation(self):
        self.advance(1)
        command = self.command("COPIED")
        self.update("UPDATE control SET live_revision=?", (self.plan["origin_revision"],))
        with self.assertRaisesRegex(Hold, "DELIVERY_BINDING_MISMATCH"):
            self.api.execute(command, self.credential("copier"))
        self.update("UPDATE control SET live_revision=?", (self.plan["revision"],))
        self.update("UPDATE qualifications SET revoked=1 WHERE role='copier'")
        with self.assertRaisesRegex(Hold, "QUALIFICATION_DENIED"):
            self.api.execute(command, self.credential("copier"))
        self.assertEqual(len(self.history()["history"]), 1)

    def test_same_bytes_different_drive_version_or_object(self):
        self.advance(1)
        command = self.command("COPIED")
        for override in ({"drive_revision": "other"}, {"object_id": "other"}, {"recognition": "other"}):
            with self.subTest(override=override):
                self.observe("stored", "copier", NOW - 300, **override)
                with self.assertRaisesRegex(Hold, "SAVED_REVISION_OR_CUSTODY_MISMATCH"):
                    self.api.execute(command, self.credential("copier"))
        self.assertEqual(len(self.history()["history"]), 1)

    def test_immutable_object_missing_or_corrupted(self):
        self.advance(1)
        command = self.command("COPIED")
        self.update("DELETE FROM observations WHERE kind='stored'")
        with self.assertRaisesRegex(Hold, "SAVED_REVISION_MISSING"):
            self.api.execute(command, self.credential("copier"))
        self.observe("stored", "copier", NOW - 300, payload=b"x" * len(PAYLOAD))
        with self.assertRaisesRegex(Hold, "SAVED_BYTES_MISMATCH"):
            self.api.execute(command, self.credential("copier"))

    def test_observation_cannot_be_attributed_to_another_actor(self):
        self.advance(2)
        self.observe("received", "copier", NOW - 200)
        with self.assertRaisesRegex(Hold, "OBSERVATION_AUTHORITY_OR_SUBJECT"):
            self.api.execute(self.command("RECEIVED"), self.credential("receiver"))

    def test_wrong_lineage_and_restore_readback(self):
        self.advance(3)
        command = self.command("RESTORED")
        self.observe("restored", "restorer", NOW - 100, derived_from="another-receipt")
        with self.assertRaisesRegex(Hold, "OBSERVATION_LINEAGE"):
            self.api.execute(command, self.credential("restorer"))
        self.observe("restored", "restorer", NOW - 100, readback=False)
        with self.assertRaisesRegex(Hold, "RESTORE_READBACK_REQUIRED"):
            self.api.execute(command, self.credential("restorer"))

    def test_actor_alias_and_auditor_overlap(self):
        self.advance(3)
        self.grant("restorer", subject="subject-receiver")
        with self.assertRaisesRegex(Hold, "SUBJECT_REUSED"):
            self.api.execute(self.command("RESTORED"), self.credential("restorer"))
        self.grant("auditor", subject="subject-receiver")
        with self.assertRaisesRegex(Hold, "AUDIT_SUBJECT_REUSED"):
            self.history()

    def test_wrong_order_or_missing_predecessor(self):
        command = self.command("COPIED", previous_request="absent", previous_receipt="1" * 64)
        with self.assertRaisesRegex(Hold, "PREDECESSOR_MISSING_OR_ORDER"):
            self.api.execute(command, self.credential("copier"))
        self.advance(1)
        self.update("DELETE FROM receipts")
        with self.assertRaisesRegex(Hold, "LEDGER_STATE_INCONSISTENT"):
            self.api.execute(self.command("COPIED"), self.credential("copier"))

    def test_request_idempotence_and_conflicting_content(self):
        self.advance(1)
        command = self.commands[0]
        self.update("UPDATE control SET held=1")
        self.assertEqual(self.api.execute(command, self.credential("custodian")), self.results[0])
        self.assertEqual(self.api.lookup(command, self.credential("auditor")), self.results[0])
        conflict = dict(command, expected_generation=4)
        with self.assertRaisesRegex(Hold, "REQUEST_CONTENT_CONFLICT"):
            self.api.lookup(conflict, self.credential("auditor"))
        with self.assertRaisesRegex(Hold, "REQUEST_CONTENT_CONFLICT"):
            self.api.execute(conflict, self.credential("custodian"))
        self.grant("custodian", subject="replacement-actor")
        with self.assertRaisesRegex(Hold, "REQUEST_SUBJECT_CONFLICT"):
            self.api.execute(command, self.credential("custodian"))
        self.assertEqual(len(self.history()["history"]), 1)

    def test_concurrent_handoff_only_commits_once(self):
        barrier = Barrier(2)
        base = self.command("REQUESTED")

        def submit(command):
            barrier.wait(timeout=2)
            try:
                return self.api.execute(command, self.credential("custodian"))["status"]
            except Hold as error:
                return str(error)

        with ThreadPoolExecutor(2) as pool:
            results = list(pool.map(submit, (base, dict(base, request="competitor"))))
        self.assertCountEqual(results, ["COMMITTED", "GENERATION_CONFLICT"])
        self.assertEqual(len(self.history()["history"]), 1)

    def test_response_lost_after_commit_uses_exact_lookup(self):
        authority = self.api

        class LostReply:
            def execute(self, command, credential):
                authority.execute(command, credential)
                raise TimeoutError

            lookup = staticmethod(authority.lookup)

        command = self.command("REQUESTED")
        first = TransferClient(LostReply(), self.journal).advance(command, self.credential("custodian"))
        replay = TransferClient(authority, self.journal).advance(command, self.credential("custodian"))
        self.assertEqual(first, replay)
        self.assertEqual(len(self.history()["history"]), 1)

    def test_unknown_after_loss_blocks_retry_and_successor_across_client_restart(self):
        calls = []

        class Disconnected:
            def execute(self, command, _credential):
                calls.append(command)
                raise TimeoutError

            def lookup(self, _command, _credential):
                raise TimeoutError

        command = self.command("REQUESTED")
        with self.assertRaisesRegex(Hold, "OUTCOME_UNKNOWN"):
            TransferClient(Disconnected(), self.journal).advance(command, self.credential("custodian"))
        client = TransferClient(Disconnected(), self.journal)
        with self.assertRaisesRegex(Hold, "OUTCOME_UNKNOWN"):
            client.advance(command, self.credential("custodian"))
        with self.assertRaisesRegex(Hold, "REQUEST_ALREADY_JOURNALED"):
            client.advance(dict(command, request="new-id"), self.credential("custodian"))
        with self.assertRaisesRegex(Hold, "PREDECESSOR_UNKNOWN"):
            successor = self.command("COPIED", previous_request=command["request"], previous_receipt="2" * 64)
            client.advance(successor, self.credential("copier"))
        self.assertEqual(calls, [command])
        self.assertEqual(self.history()["history"], [])

    def test_earlier_unknown_blocks_progress_even_if_direct_predecessor_matches(self):
        client = TransferClient(self.api, self.journal)
        for state in STATES[:2]:
            command = self.command(state)
            self.commands.append(command)
            self.results.append(client.advance(command, self.credential(ROLES[state])))
        authority = self.api

        class EarlierUnknown:
            def execute(self, _command, _credential):
                raise AssertionError("must not send the successor")

            def lookup(self, command, credential):
                if command["state"] == "REQUESTED":
                    return {"status": "UNKNOWN"}
                return authority.lookup(command, credential)

        client = TransferClient(EarlierUnknown(), self.journal)
        with self.assertRaisesRegex(Hold, "PREDECESSOR_UNKNOWN"):
            client.advance(self.command("RECEIVED"), self.credential("receiver"))
        self.assertEqual(len(self.history()["history"]), 2)

    def test_receipt_insertion_and_state_update_are_atomic(self):
        self.update("""CREATE TRIGGER fail_update BEFORE UPDATE ON control BEGIN
                       SELECT RAISE(ABORT, 'fixture write failure'); END""")
        with self.assertRaisesRegex(sqlite3.IntegrityError, "fixture write failure"):
            self.advance(1)
        readback = self.history()
        self.assertEqual(readback["checkpoint"]["generation"], 3)
        self.assertEqual(readback["source_state"], "ACTIVE")
        self.assertEqual(readback["history"], [])
        self.assertEqual(self.api.lookup(self.command("REQUESTED"), self.credential("auditor")), {"status": "UNKNOWN"})

    def test_restart_in_other_process_after_restore(self):
        self.advance(3)
        request = self.command("RESTORED")
        child_input = {"db": str(self.durable_db), "anchor": self.history()["checkpoint"],
                       "request": request, "credential": self.credential("restorer"), "now": NOW}
        setup = """
import json, os, sys
from synthetic_authority import SyntheticAuthority
record = json.load(sys.stdin)
api = SyntheticAuthority(record["db"], clock=lambda: record["now"], anchor=record["anchor"])
credential = record["credential"]
"""
        writer = setup + """
print(json.dumps({"pid": os.getpid(), "result": api.execute(record["request"], credential)}))
"""
        reader = setup + """
print(json.dumps({"pid": os.getpid(), "readback": api.readback(credential),
                  "lookup": api.lookup(record["request"], credential)}))
"""

        def run(script):
            child = subprocess.run([sys.executable, "-B", "-c", script], cwd=Path(__file__).parent,
                                   input=encode(child_input), text=True, capture_output=True, check=True, timeout=15)
            return json.loads(child.stdout)

        written = run(writer)
        readback = self.history()
        child_input.update(anchor=readback["checkpoint"], credential=self.credential("auditor"))
        reopened = run(reader)
        self.assertEqual(len({os.getpid(), written["pid"], reopened["pid"]}), 3)
        self.assertEqual(reopened["readback"], readback)
        self.assertEqual(reopened["readback"]["integrity"], "ok")
        self.assertEqual(reopened["lookup"], written["result"])

    def test_rollback_detected_when_both_control_and_receipts_are_old(self):
        self.advance(1)
        old = self.root / "old.sqlite"
        with closing(sqlite3.connect(self.durable_db)) as db, closing(sqlite3.connect(old)) as snapshot:
            db.backup(snapshot)
        self.advance(4)
        checkpoint = self.history()["checkpoint"]
        restored_old = SyntheticAuthority(old, clock=lambda: NOW, anchor=checkpoint)
        with self.assertRaisesRegex(Hold, "REGISTRY_ROLLBACK"):
            restored_old.readback(self.credential("auditor"))

    def test_same_generation_different_branch_or_old_schema(self):
        self.advance(1)
        anchor = self.history()["checkpoint"]
        self.update("UPDATE receipts SET receipt=json_set(receipt,'$.issued_at',?)", (NOW + 1,))
        reopened = SyntheticAuthority(self.durable_db, clock=lambda: NOW, anchor=anchor)
        with self.assertRaisesRegex(Hold, "REGISTRY_BRANCH_OR_EPOCH_MISMATCH"):
            reopened.lookup(self.commands[0], self.credential("auditor"))
        self.update("PRAGMA user_version=3")
        with self.assertRaisesRegex(Hold, "SCHEMA_MISMATCH"):
            reopened.lookup(self.commands[0], self.credential("auditor"))

    def test_anchor_cannot_mask_copy_state_rollback(self):
        self.advance(4)
        anchor = self.history()["checkpoint"]
        self.update("UPDATE control SET destination_state='STAGED'")
        reopened = SyntheticAuthority(self.durable_db, clock=lambda: NOW, anchor=anchor)
        with self.assertRaisesRegex(Hold, "LEDGER_STATE_INCONSISTENT"):
            reopened.readback(self.credential("auditor"))
        with self.assertRaisesRegex(Hold, "LEDGER_STATE_INCONSISTENT"):
            reopened.lookup(self.commands[-1], self.credential("auditor"))

    def test_changed_adoption_reference_blocks_next_stage(self):
        self.advance(1)
        self.update("UPDATE control SET adoption_ref='a-different-adoption'")
        with self.assertRaisesRegex(Hold, "PREDECESSOR_MISMATCH"):
            self.api.execute(self.command("COPIED"), self.credential("copier"))

    def test_reconcile_blocks_unknown_and_mismatched_complete_receipt(self):
        self.advance(4)
        history = self.history()["history"]
        lookups = {c["request"]: self.api.lookup(c, self.credential("auditor")) for c in self.commands}
        key = self.commands[1]["request"]
        bad = deepcopy(lookups)
        bad[key]["receipt"]["plan"]["drive_revision"] = "other-version"
        verdict = reconcile(self.commands, history, bad)
        self.assertEqual(list(verdict.values()), ["MATCHED", "FAIL", "UNKNOWN", "UNKNOWN", "UNKNOWN"])
        lookups[key] = {"status": "UNKNOWN"}
        verdict = reconcile(self.commands, history, lookups)
        self.assertEqual(list(verdict.values()), ["MATCHED", "UNKNOWN", "UNKNOWN", "UNKNOWN", "UNKNOWN"])


if __name__ == "__main__":
    unittest.main()
