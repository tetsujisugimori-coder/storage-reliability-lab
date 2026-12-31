import unittest

from preflight import IDENTITY, LEDGER_BINDING, ROLES, STATES, ledger_readback, preflight


class TransferPreflightTests(unittest.TestCase):
    def setUp(self):
        self.plan = {"trial": "trial-1", "registry": "isolated", "transfer": "job-1",
                     "evidence": "example", "size": 10, "sha256": "a" * 64,
                     "revision": 1, "object_id": "file-1", "drive_revision": "version-1",
                     "create_request": "saved-1", "drive_folder": "folder", "provenance": "source-reference",
                     "source_copy": "old", "source_location": "n3", "destination_copy": "candidate",
                     "destination_location": "drive"}
        self.central = {key: self.plan[key] for key in (*IDENTITY, "registry", "revision")}
        self.central.update(hold=False, qualified=True, expires_unix=100)
        self.saved = dict(self.plan, subject="copier")
        self.received = dict(self.plan, subject="receiver")
        self.restored = dict(self.plan, subject="restorer")
        self.receipts, self.lookups, self.stages = [], {}, {}
        previous = None
        for generation, state in enumerate(STATES, start=4):
            request = f"req-{generation}"
            self.stages[state] = {"request": request, "subject": f"operator-{generation}"}
            self.receipts.append({**{key: self.plan[key] for key in LEDGER_BINDING}, **self.stages[state],
                                  "role": ROLES[state], "state": state, "generation": generation,
                                  "previous_request": previous})
            self.lookups[request] = {"status": "COMMITTED", "state": state, "generation": generation}
            previous = request

    def admission(self, now=99):
        return preflight(self.plan, self.central, self.saved, self.received, self.restored, now=now)

    def audit(self):
        return ledger_readback(self.plan, self.stages, self.receipts, self.lookups)

    def test_matching_observations_and_ledger(self):
        self.assertFalse(any(self.admission().values()))
        self.assertEqual(self.audit(), dict.fromkeys(STATES, "MATCHED"))

    def test_expired_delivery_blocks_request_and_activation(self):
        self.assertIn("CENTRAL_EXPIRY_UNKNOWN_OR_PAST", self.admission(now=100)["REQUESTED"])
        self.assertEqual(self.admission(now=101)["ACTIVATED"], ["PRIOR_STAGE_BLOCKED"])

    def test_central_hold_and_qualification_unknown(self):
        self.central.update(hold=True, qualified=None)
        self.assertEqual(self.admission()["REQUESTED"],
                         ["CENTRAL_HOLD_OR_UNKNOWN", "CENTRAL_QUALIFICATION_UNKNOWN_OR_DENIED"])

    def test_same_bytes_different_provider_revision(self):
        self.received["drive_revision"] = "version-2"
        self.assertEqual(self.admission()["RECEIVED"], ["DIFFERENT_DRIVE_REVISION"])

    def test_copy_binding_missing_and_request_differs(self):
        self.saved.pop("drive_folder")
        self.saved["create_request"] = "another-request"
        self.assertEqual(self.admission()["COPIED"], ["DIFFERENT_CREATE_REQUEST", "MISSING_OR_INVALID_DRIVE_FOLDER"])

    def test_same_actor_receives_and_restores(self):
        self.restored["subject"] = self.received["subject"]
        self.assertEqual(self.admission()["RESTORED"], ["SUBJECT_REUSED"])

    def test_unknown_participant_and_boolean_size(self):
        self.restored.update(subject=None, size=True)
        self.assertEqual(self.admission()["RESTORED"], ["MISSING_OR_INVALID_SIZE", "SUBJECT_UNKNOWN"])

    def test_observations_do_not_count_as_ledger_receipts(self):
        self.receipts = []
        self.assertEqual(self.audit(), dict.fromkeys(STATES, "UNKNOWN"))

    def test_interrupted_history_keeps_only_verified_prefix(self):
        self.receipts = self.receipts[:2]
        self.assertEqual(list(self.audit().values()), ["MATCHED", "MATCHED", "UNKNOWN", "UNKNOWN", "UNKNOWN"])

    def test_missing_response_resolved_by_exact_lookup(self):
        request = self.receipts[-1]["request"]
        response = self.lookups[request]
        self.lookups[request] = {"status": "UNKNOWN"}
        self.assertEqual(self.audit()["ACTIVATED"], "UNKNOWN")
        self.lookups[request] = response
        self.assertEqual(self.audit()["ACTIVATED"], "MATCHED")

    def test_duplicate_request_and_skipped_receipt(self):
        original = self.receipts.copy()
        self.receipts = [original[0], original[0]]
        self.assertEqual(self.audit()["COPIED"], "FAIL")
        self.receipts = [original[0], *original[2:]]
        self.assertEqual(self.audit()["COPIED"], "FAIL")

    def test_wrong_role_and_wrong_copy_are_detected(self):
        self.receipts[1]["role"] = "receiver"
        self.receipts[2]["destination_copy"] = "another-destination"
        self.assertEqual(self.audit()["COPIED"], "FAIL")
        self.assertEqual(self.audit()["RECEIVED"], "FAIL")

    def test_lookup_generation_must_match_history(self):
        self.lookups[self.receipts[1]["request"]]["generation"] += 1
        self.assertEqual(self.audit()["COPIED"], "FAIL")
        self.assertEqual(self.audit()["ACTIVATED"], "UNKNOWN")

    def test_unknown_predecessor_blocks_confirmed_later_lookups(self):
        request = self.receipts[1]["request"]
        self.lookups[request] = {"status": "UNKNOWN"}
        self.assertEqual(list(self.audit().values()),
                         ["MATCHED", "UNKNOWN", "UNKNOWN", "UNKNOWN", "UNKNOWN"])


if __name__ == "__main__":
    unittest.main()
