"""Central-side contract candidate. Accepts synthetic SQLite fixtures only."""

from contextlib import closing, contextmanager
from hashlib import sha256
import json
from pathlib import Path
import sqlite3
import time

from preflight import ROLES, STATES, field
from transfer_contract import Hold, SCHEMA, confirmed, digest, encode, reconcile, valid_binding, valid_command


USER_VERSION = 4801
INITIAL_GENERATION = 3
KINDS = {"COPIED": "stored", "RECEIVED": "received", "RESTORED": "restored", "ACTIVATED": "restored"}
COPY_STATES = {
    None: ("ACTIVE", "ABSENT"),
    "REQUESTED": ("ACTIVE", "ABSENT"), "COPIED": ("ACTIVE", "STAGED"),
    "RECEIVED": ("ACTIVE", "RECEIVED"), "RESTORED": ("ACTIVE", "RESTORED"),
    "ACTIVATED": ("RETAINED", "ACTIVE"),
}
DRIVE_FIELDS = {
    "origin_trial", "origin_revision", "evidence", "provenance", "object_id", "drive_revision",
    "drive_folder", "create_request", "recognition", "retain_until", "custody_subject",
}


class ExistingRevision:
    """Read existing bytes and attestations from a central transaction's fixture snapshot."""

    def check(self, db, kind, plan, source, now, subject=None):
        row = db.execute("SELECT detail, payload FROM observations WHERE kind=?", (kind,)).fetchone()
        if row is None:
            raise Hold("SAVED_REVISION_MISSING" if kind == "stored" else "OBSERVATION_MISSING")
        detail = json.loads(row["detail"])
        if any(detail.get(key) != plan[key] for key in DRIVE_FIELDS):
            raise Hold("SAVED_REVISION_OR_CUSTODY_MISMATCH")
        if (detail.get("method") != "SYNTHETIC_PINNED" or field(detail, "reference") is None
                or field(detail, "subject") is None
                or subject is not None and detail["subject"] != subject):
            raise Hold("OBSERVATION_AUTHORITY_OR_SUBJECT")
        if kind == "stored" and detail["subject"] != plan["custody_subject"]:
            raise Hold("OBSERVATION_AUTHORITY_OR_SUBJECT")
        when = detail.get("observed_at")
        if type(when) is not int or not 0 < when <= now:
            raise Hold("OBSERVATION_TIME")
        if kind == "restored" and (detail.get("was_empty") is not True or detail.get("readback") is not True):
            raise Hold("RESTORE_READBACK_REQUIRED")
        payload = row["payload"]
        if len(payload) != plan["size"] or sha256(payload).hexdigest() != plan["sha256"] or payload != source:
            raise Hold("SAVED_BYTES_MISMATCH")
        evidence = {"kind": kind, "reference": detail["reference"], "subject": detail["subject"],
                    "observed_at": when, "method": detail["method"]}
        if kind in {"received", "restored"}:
            if field(detail, "derived_from") is None:
                raise Hold("OBSERVATION_LINEAGE")
            evidence["derived_from"] = detail["derived_from"]
        return evidence


class SyntheticAuthority:
    def __init__(self, path, *, clock=time.time, anchor=None):
        self.path = Path(path).resolve()
        self.clock = clock
        self.anchor = anchor
        self.storage = ExistingRevision()

    @classmethod
    def provision(cls, path, plan, source, expires, adoption_ref, *, keep_source_active=True):
        if (not valid_binding(plan) or type(source) is not bytes or len(source) != plan["size"]
                or sha256(source).hexdigest() != plan["sha256"] or type(expires) is not int
                or type(keep_source_active) is not bool):
            raise Hold("INVALID_FIXTURE")
        authority = cls(path)
        with authority.path.open("xb"):
            pass
        with closing(sqlite3.connect(authority.path)) as db, db:
            db.executescript(f"""
                PRAGMA user_version={USER_VERSION};
                CREATE TABLE control (
                    id INTEGER PRIMARY KEY CHECK(id=1), plan TEXT NOT NULL, source BLOB NOT NULL,
                    expires INTEGER NOT NULL, live_revision INTEGER NOT NULL, live_digest TEXT NOT NULL,
                    held INTEGER NOT NULL, generation INTEGER NOT NULL, source_state TEXT NOT NULL,
                    destination_state TEXT NOT NULL, keep_source_active INTEGER NOT NULL,
                    adoption_ref TEXT, adopted_plan_digest TEXT);
                CREATE TABLE qualifications (
                    credential_ref TEXT PRIMARY KEY, grant_ref TEXT NOT NULL, subject TEXT NOT NULL, role TEXT NOT NULL,
                    trial TEXT NOT NULL, expires INTEGER NOT NULL, revoked INTEGER NOT NULL,
                    may_lookup INTEGER NOT NULL);
                CREATE TABLE observations (kind TEXT PRIMARY KEY, detail TEXT NOT NULL, payload BLOB NOT NULL);
                CREATE TABLE receipts (
                    request TEXT PRIMARY KEY, command TEXT NOT NULL, generation INTEGER UNIQUE NOT NULL,
                    state TEXT UNIQUE NOT NULL, receipt TEXT NOT NULL);
                """)
            db.execute("""INSERT INTO control VALUES (1,?,?,?,?,?,0,?,'ACTIVE','ABSENT',?,?,?)""",
                       (encode(plan), source, expires, plan["revision"], plan["delivery_digest"],
                        INITIAL_GENERATION, keep_source_active, adoption_ref,
                        digest(plan) if adoption_ref else None))
        return authority

    @contextmanager
    def _transaction(self, *, write=False):
        mode = "rw" if write else "ro"
        with closing(sqlite3.connect(self.path.as_uri() + f"?mode={mode}", uri=True, timeout=5)) as db, db:
            db.row_factory = sqlite3.Row
            db.execute("BEGIN IMMEDIATE" if write else "BEGIN")
            if db.execute("PRAGMA user_version").fetchone()[0] != USER_VERSION:
                raise Hold("SCHEMA_MISMATCH")
            control = db.execute("SELECT * FROM control WHERE id=1").fetchone()
            if control is None:
                raise Hold("AUTHORITY_MISSING")
            plan = json.loads(control["plan"])
            if self.anchor is not None:
                self._verify_anchor(db, control, plan)
            history = self._validated_history(db, control, plan)
            yield db, control, plan, history

    @staticmethod
    def _validated_history(db, control, plan):
        commands, receipts, lookups = [], [], {}
        for row in db.execute("SELECT * FROM receipts ORDER BY generation"):
            command, receipt = json.loads(row["command"]), json.loads(row["receipt"])
            if (type(receipt) is not dict or receipt.get("plan") != plan
                    or receipt.get("request") != row["request"] or receipt.get("state") != row["state"]
                    or receipt.get("generation") != row["generation"]
                    or row["generation"] != INITIAL_GENERATION + len(receipts) + 1):
                raise Hold("LEDGER_RECEIPT_INCONSISTENT")
            commands.append(command)
            receipts.append(receipt)
            lookups[row["request"]] = {"status": "COMMITTED", "receipt": receipt}
        checked = reconcile(commands, receipts, lookups)
        if any(checked[state] != "MATCHED" for state in STATES[:len(receipts)]):
            raise Hold("LEDGER_RECEIPT_INCONSISTENT")
        last = receipts[-1]["state"] if receipts else None
        if (control["generation"] != INITIAL_GENERATION + len(receipts)
                or (control["source_state"], control["destination_state"]) != COPY_STATES[last]
                or last == "ACTIVATED" and control["keep_source_active"] != 0):
            raise Hold("LEDGER_STATE_INCONSISTENT")
        return receipts

    def _authorize(self, db, plan, credential, now, *, role=None, lookup=False):
        if not isinstance(credential, str) or not credential:
            raise Hold("QUALIFICATION_DENIED")
        ref = sha256(credential.encode("utf-8")).hexdigest()
        actor = db.execute("SELECT * FROM qualifications WHERE credential_ref=?", (ref,)).fetchone()
        if (actor is None or actor["trial"] != plan["trial"] or actor["revoked"] != 0
                or actor["expires"] <= now or (role is not None and actor["role"] != role)
                or not actor["subject"].strip() or not actor["grant_ref"].strip()
                or (lookup and actor["may_lookup"] != 1)):
            raise Hold("QUALIFICATION_DENIED")
        return actor

    @staticmethod
    def _recorded(db, command):
        row = db.execute("SELECT command, receipt FROM receipts WHERE request=?", (command["request"],)).fetchone()
        if row is None:
            return None
        if row["command"] != encode(command):
            raise Hold("REQUEST_CONTENT_CONFLICT")
        receipt = json.loads(row["receipt"])
        reply = {"status": "COMMITTED", "receipt": receipt}
        if not confirmed(command, reply):
            raise Hold("RECEIPT_INVALID")
        return reply

    def execute(self, command, credential):
        if not valid_command(command):
            raise Hold("INVALID_COMMAND")
        state = command["state"]
        with self._transaction(write=True) as (db, control, plan, history):
            now = int(self.clock())
            actor = self._authorize(db, plan, credential, now, role=ROLES[state])
            prior = self._recorded(db, command)
            if prior is not None:
                if prior["receipt"]["subject"] != actor["subject"]:
                    raise Hold("REQUEST_SUBJECT_CONFLICT")
                return prior
            self._check_admission(control, plan, command, now)
            previous = self._check_predecessor(history, command, actor, now, control["adoption_ref"])
            evidence = self._check_evidence(db, control, plan, state, actor, previous, now)
            receipt = {
                "schema": SCHEMA, "plan": plan, "request": command["request"], "request_digest": digest(command),
                "state": state, "previous_request": command["previous_request"],
                "previous_receipt": command["previous_receipt"], "generation": control["generation"] + 1,
                "subject": actor["subject"], "role": actor["role"], "issued_at": now,
                "qualification_ref": actor["grant_ref"],
                "adoption_ref": control["adoption_ref"], "attestation": evidence,
            }
            # Sample clock after evidence validation. Policy and qualification rows remain locked until commit.
            issued = int(self.clock())
            self._check_admission(control, plan, command, issued)
            self._authorize(db, plan, credential, issued, role=ROLES[state])
            if issued < now:
                raise Hold("CLOCK_REGRESSION")
            receipt["issued_at"] = issued
            reply = {"status": "COMMITTED", "receipt": receipt}
            if not confirmed(command, reply):
                raise Hold("RECEIPT_INVALID")
            source, destination = COPY_STATES[state]
            db.execute("INSERT INTO receipts VALUES (?,?,?,?,?)",
                       (command["request"], encode(command), receipt["generation"], state, encode(receipt)))
            db.execute("UPDATE control SET generation=?, source_state=?, destination_state=? WHERE id=1",
                       (receipt["generation"], source, destination))
            # A lease expiring while the statements ran also rolls back the transaction.
            final_time = int(self.clock())
            if final_time < issued:
                raise Hold("CLOCK_REGRESSION")
            self._check_admission(control, plan, command, final_time)
            self._authorize(db, plan, credential, final_time, role=ROLES[state])
            return reply

    @staticmethod
    def _check_admission(control, plan, command, now):
        if control["held"] != 0:
            raise Hold("CENTRAL_HOLD")
        if control["expires"] <= now:
            raise Hold("DELIVERY_EXPIRED")
        if (command["plan"] != plan or control["live_revision"] != plan["revision"]
                or control["live_digest"] != plan["delivery_digest"]):
            raise Hold("DELIVERY_BINDING_MISMATCH")
        if (field({"ref": control["adoption_ref"]}, "ref") is None
                or control["adopted_plan_digest"] != digest(plan) or plan["retain_until"] <= now):
            raise Hold("CUSTODY_OR_ADOPTION_UNCONFIRMED")
        if control["generation"] != command["expected_generation"]:
            raise Hold("GENERATION_CONFLICT")
        expected_destination = {
            "REQUESTED": "ABSENT", "COPIED": "ABSENT", "RECEIVED": "STAGED",
            "RESTORED": "RECEIVED", "ACTIVATED": "RESTORED",
        }
        if (control["source_state"] != "ACTIVE"
                or control["destination_state"] != expected_destination[command["state"]]):
            raise Hold("COPY_STATE_CONFLICT")
        if command["state"] == "ACTIVATED" and control["keep_source_active"] != 0:
            raise Hold("SOURCE_MUST_STAY_ACTIVE")

    @staticmethod
    def _check_predecessor(history, command, actor, now, adoption_ref):
        index = STATES.index(command["state"])
        if len(history) != index:
            raise Hold("PREDECESSOR_MISSING_OR_ORDER")
        checked = history[-1] if history else None
        if checked and (checked["request"] != command["previous_request"]
                        or digest(checked) != command["previous_receipt"]
                        or checked["generation"] != command["expected_generation"]
                        or checked["adoption_ref"] != adoption_ref
                        or checked["issued_at"] > now):
            raise Hold("PREDECESSOR_MISMATCH")
        if actor["subject"] in {receipt["subject"] for receipt in history}:
            raise Hold("SUBJECT_REUSED")
        return checked

    def _check_evidence(self, db, control, plan, state, actor, previous, now):
        source = control["source"]
        if len(source) != plan["size"] or sha256(source).hexdigest() != plan["sha256"]:
            raise Hold("SOURCE_BYTES_MISMATCH")
        if state == "REQUESTED":
            return {"kind": "source", "reference": plan["source_evidence"], "subject": actor["subject"],
                    "observed_at": now, "method": "SYNTHETIC_PINNED"}
        stored = self.storage.check(db, "stored", plan, source, now)
        if state == "COPIED":
            if stored["subject"] != actor["subject"]:
                raise Hold("OBSERVATION_AUTHORITY_OR_SUBJECT")
            return stored
        raw = db.execute("SELECT receipt FROM receipts WHERE state='COPIED'").fetchone()[0]
        if stored != json.loads(raw)["attestation"]:
            raise Hold("STORAGE_ATTESTATION_CHANGED")
        subject = previous["subject"] if state == "ACTIVATED" else actor["subject"]
        evidence = self.storage.check(db, KINDS[state], plan, source, now, subject)
        if state in {"RECEIVED", "RESTORED"} and (
                evidence["derived_from"] != previous["attestation"]["reference"]
                or evidence["observed_at"] < previous["attestation"]["observed_at"]):
            raise Hold("OBSERVATION_LINEAGE")
        if state == "ACTIVATED" and evidence != previous["attestation"]:
            raise Hold("RESTORE_ATTESTATION_CHANGED")
        return evidence

    def lookup(self, command, credential):
        if not valid_command(command):
            raise Hold("INVALID_COMMAND")
        with self._transaction() as (db, _control, plan, _history):
            self._authorize(db, plan, credential, int(self.clock()), lookup=True)
            if command["plan"] != plan:
                raise Hold("TRIAL_OR_PLAN_MISMATCH")
            return self._recorded(db, command) or {"status": "UNKNOWN"}

    def readback(self, credential):
        with self._transaction() as (db, control, plan, history):
            actor = self._authorize(db, plan, credential, int(self.clock()), role="auditor", lookup=True)
            if actor["subject"] in {row["subject"] for row in history}:
                raise Hold("AUDIT_SUBJECT_REUSED")
            checkpoint = self._checkpoint(db, plan, control["generation"])
            return {"history": history, "checkpoint": checkpoint,
                    "source_state": control["source_state"], "destination_state": control["destination_state"],
                    "integrity": db.execute("PRAGMA integrity_check").fetchone()[0]}

    @staticmethod
    def _checkpoint(db, plan, generation):
        row = db.execute("SELECT receipt FROM receipts WHERE generation=?", (generation,)).fetchone()
        if row is None and generation != INITIAL_GENERATION:
            raise Hold("CHECKPOINT_RECEIPT_MISSING")
        return {"schema": SCHEMA, "registry": plan["registry"], "epoch": plan["epoch"],
                "generation": generation, "receipt_digest": digest(json.loads(row["receipt"])) if row else None}

    def _verify_anchor(self, db, control, plan):
        generation = self.anchor.get("generation")
        if type(generation) is not int or not INITIAL_GENERATION <= generation <= control["generation"]:
            raise Hold("REGISTRY_ROLLBACK")
        if self._checkpoint(db, plan, generation) != self.anchor:
            raise Hold("REGISTRY_BRANCH_OR_EPOCH_MISMATCH")
