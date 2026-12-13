"""Windows synthetic storage controls. Uses fresh directories and sample data only."""

import argparse
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
import ctypes
from datetime import datetime
import hashlib
import io
import json
import os
from pathlib import Path
import shutil
import sqlite3
import stat
import subprocess
import sys
import tempfile
from threading import Barrier
import zipfile


def canonical_json(value):
    return json.dumps(value, sort_keys=True, ensure_ascii=False, separators=(",", ":")).encode()


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def sample(label):
    return canonical_json({
        "body": f"Synthetic {label}",
        "attachments": [{"id": "a1", "hex": f"Attachment for {label}".encode().hex()}],
    })


class GenerationStore:
    def __init__(self, database):
        self.database = database

    @contextmanager
    def connect(self):
        db = sqlite3.connect(self.database, isolation_level=None, timeout=15)
        try:
            db.execute("PRAGMA synchronous=FULL")
            with db:
                yield db
        finally:
            db.close()

    def initialize(self):
        with self.connect() as db:
            db.executescript("""
                CREATE TABLE generations(
                    number INTEGER PRIMARY KEY,
                    digest TEXT NOT NULL,
                    data BLOB NOT NULL
                );
                CREATE TABLE candidates(
                    digest TEXT PRIMARY KEY,
                    data BLOB NOT NULL
                );
                CREATE TABLE conflicts(
                    checked_digest TEXT NOT NULL,
                    changed_digest TEXT NOT NULL,
                    proposed_digest TEXT NOT NULL
                );
            """)
            original = sample("original")
            db.execute("INSERT INTO generations VALUES (1, ?, ?)", (sha256(original), original))

    @staticmethod
    def head(db):
        return db.execute("""
            SELECT number, digest, data FROM generations ORDER BY number DESC LIMIT 1
        """).fetchone()

    def read(self):
        with self.connect() as db:
            head = self.head(db)
        if sha256(head[2]) != head[1]:
            raise RuntimeError("Generation readback hash mismatch")
        return head

    @staticmethod
    def keep(db, data):
        digest = sha256(data)
        db.execute("INSERT OR IGNORE INTO candidates VALUES (?, ?)", (digest, data))
        return digest

    def hold(self, data):
        with self.connect() as db:
            return self.keep(db, data)

    def compare_and_commit(self, checked, proposed, exit_phase=None):
        with self.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            current = self.head(db)
            if current[:2] != checked[:2]:
                digests = [self.keep(db, data) for data in (checked[2], current[2], proposed)]
                db.execute("INSERT INTO conflicts VALUES (?, ?, ?)", digests)
                db.commit()
                return "HOLD"
            db.execute("INSERT INTO generations VALUES (?, ?, ?)", (
                current[0] + 1, sha256(proposed), proposed,
            ))
            if exit_phase == "before-commit":
                os._exit(17)
            db.commit()
            if exit_phase == "after-commit":
                os._exit(17)
            return "COMMITTED"


def inspect_volume(root):
    fs_type = ctypes.create_unicode_buffer(32)
    call = ctypes.windll.kernel32.GetVolumeInformationW
    succeeded = call(root.anchor, None, 0, None, None, None, fs_type, len(fs_type))
    return fs_type.value if succeeded else "UNKNOWN"


def create_junction(alias, destination):
    # This creates a junction under a new synthetic root. Neither name can be
    # supplied by an external caller or refer to existing production data.
    shell = shutil.which("powershell.exe") or shutil.which("pwsh.exe")
    if shell is None:
        return False
    src, dst = (str(path).replace("'", "''") for path in (alias, destination))
    result = subprocess.run([
        shell, "-NoLogo", "-NoProfile", "-NonInteractive", "-Command",
        f"$ErrorActionPreference='Stop'; New-Item -ItemType Junction -Path '{src}' -Target '{dst}' | Out-Null",
    ], capture_output=True, timeout=20)
    return result.returncode == 0


def reparse_point(path):
    return bool(path.lstat().st_file_attributes & stat.FILE_ATTRIBUTE_REPARSE_POINT)


def classify_destination(configured, expected, old_root, starting_inode):
    # This is a demonstration of fail-closed inspection before use. Its
    # result is not a filesystem authorization or an atomic path reservation.
    if reparse_point(configured):
        return "REPARSE"
    resolved = configured.resolve(strict=True)
    if resolved == old_root or old_root in resolved.parents:
        return "OLD_PATH"
    if resolved != expected:
        return "UNEXPECTED_PATH"
    stat_now = resolved.stat()
    if (stat_now.st_dev, stat_now.st_ino) != starting_inode:
        return "IDENTITY_CHANGED"
    return "EXPECTED"


def run(base):
    if os.name != "nt":
        raise SystemExit("Designed for Windows.")
    root = Path(tempfile.mkdtemp(prefix="srl21-fixture-", dir=base)).resolve()
    old = root / "old"
    new = root / "new"
    external = root / "incoming"
    for directory in (old, new, external):
        directory.mkdir()
    checks = []

    def record(name, passed, observation):
        assert passed is None or passed, (name, observation)
        state = "PASS" if passed else "NOT_TESTED"
        checks.append({"id": name, "status": state, "observation": observation})

    original = sample("current")
    late = sample("late old")
    current_file = new / "draft.json"
    old_file = old / "draft.json"
    current_file.write_bytes(original)
    old_file.write_bytes(late)
    record("separate", sha256(current_file.read_bytes()) == sha256(original), "旧側の保存後も別パスの新版ハッシュ一致")

    shared = external / "shared.json"
    shared.write_bytes(original)
    shared.write_bytes(late)
    record("shared", shared.read_bytes() == late, "同一パスの正常な遅延保存で新版データが上書きされる対照")

    probe = subprocess.run([
        sys.executable, "-c",
        "import pathlib, sys; pathlib.Path(sys.argv[1]).write_bytes(b'same token')",
        str(new / "same-token.txt")
    ], capture_output=True, timeout=15)
    record("same-principal", probe.returncode == 0 and (new / "same-token.txt").read_bytes() == b"same token",
           "同じWindowsトークンで起動した子プロセスは新版フォルダーに書込めた")

    acl_states = []
    for directory in (old, new):
        acl_states.append(subprocess.run(["icacls.exe", str(directory)],
                                         capture_output=True, timeout=10).returncode)
    record("acl-readout", True if acl_states == [0, 0] else None,
           "旧・新の合成ディレクトリでicacls読取り完了" if acl_states == [0, 0]
           else "合成ディレクトリのACL表示を取得できなかった")

    directory_identity = new.stat()
    token = (directory_identity.st_dev, directory_identity.st_ino)
    record("valid", classify_destination(new, new, old, token) == "EXPECTED", "作成した新版領域の正常対照")
    record("legacy-path", classify_destination(old, new, old, token) == "OLD_PATH",
           "旧版パスを新版と誤設定した場合の拒否")
    alias = root / "junction"
    if create_junction(alias, old):
        record("junction", alias.resolve(strict=True) == old and
               classify_destination(alias, new, old, token) == "REPARSE",
               "旧版を指す実ジャンクションを候補の設定で拒否")
    else:
        record("junction", None, "この実行でジャンクションを作成できなかった")

    new.rename(root / "new-original")
    new.mkdir()
    record("same-name-replaced", classify_destination(new, new, old, token) == "IDENTITY_CHANGED",
           "同じパスに作り直したフォルダーを別実体と識別")

    db = GenerationStore(new / "generation.sqlite3")
    db.initialize()
    checked = db.read()
    packed = io.BytesIO()
    with zipfile.ZipFile(packed, "w") as backup:
        backup.writestr("manuscript.json", sample("old ZIP"))
    zip_data = packed.getvalue()
    with zipfile.ZipFile(io.BytesIO(zip_data)) as backup:
        assert backup.testzip() is None
    db.hold(zip_data)
    db.hold(late)
    with db.connect() as sql:
        held = {row[0]: row[1] for row in sql.execute("SELECT digest, data FROM candidates")}
    record("candidate-only", db.read() == checked and held == {sha256(zip_data): zip_data, sha256(late): late},
           "古い合成ZIPと外部原稿を候補に格納し、正本バイトと世代は同一")

    rendezvous = Barrier(2)

    def concurrent(label):
        rendezvous.wait(timeout=10)
        return db.compare_and_commit(checked, sample(label))

    with ThreadPoolExecutor(2) as pool:
        outcomes = list(pool.map(concurrent, ("writer A", "writer B")))
    current = db.read()
    record("single-commit", sorted(outcomes) == ["COMMITTED", "HOLD"] and current[0] == 2,
           "同じ世代を照合した2件から1件だけ確定")
    with db.connect() as sql:
        preserved = {row[0]: row[1] for row in sql.execute("SELECT digest, data FROM candidates")}
        conflict = sql.execute("SELECT * FROM conflicts").fetchone()
    expected_bytes = {checked[2], sample("writer A"), sample("writer B")}
    record("conflict-bytes", set(preserved[digest] for digest in conflict) == expected_bytes and
           all(sha256(preserved[digest]) == digest for digest in conflict),
           "照合時、変化後、確定を保留した保存要求の本文・添付3組をハッシュ照合")

    with db.connect() as sql:
        prior = sql.execute("SELECT digest, data FROM generations WHERE number=1").fetchone()
    record("prior-generation", prior == checked[1:], "履歴の第1世代を元の本文・添付と再照合")

    for phase in ("before-commit", "after-commit"):
        killed = subprocess.run([
            sys.executable, str(Path(__file__).resolve()), "--child", str(db.database), phase,
        ], capture_output=True, timeout=15)
        recovered = db.read()
        expected = current if phase == "before-commit" else (current[0] + 1, sha256(sample(phase)), sample(phase))
        record(phase, killed.returncode == 17 and recovered == expected,
               "確定前の子プロセス異常終了後に旧世代を読戻し" if phase == "before-commit"
               else "確定後の子プロセスの応答消失後に新版の本文・添付を読戻し")

    with db.connect() as sql:
        integrity = sql.execute("PRAGMA integrity_check").fetchone()[0]
    record("sqlite-integrity", integrity == "ok", "異常終了再起動後にSQLite integrity_checkがok")
    return {
        "recorded_at": datetime.now().astimezone().isoformat(timespec="seconds"),
        "platform": "Windows",
        "filesystem": inspect_volume(root),
        "python": sys.version.split()[0],
        "sqlite": sqlite3.sqlite_version,
        "checks": checks,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--child", nargs=2, help=argparse.SUPPRESS)
    parser.add_argument("--output", type=Path)
    options = parser.parse_args()
    if options.child:
        database, phase = options.child
        store = GenerationStore(Path(database))
        store.compare_and_commit(store.read(), sample(phase), exit_phase=phase)
        raise RuntimeError("Crash probe unexpectedly returned")
    output = options.output
    base = output.resolve().parent if output else Path.cwd()
    result = run(base)
    report = json.dumps(result, ensure_ascii=False, indent=2) + "\n"
    if output:
        with output.open("x", encoding="utf-8", newline="\n") as file:
            file.write(report)
    print(report, end="")


if __name__ == "__main__":
    main()
