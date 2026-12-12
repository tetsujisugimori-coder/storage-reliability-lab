"""Prepare new isolated kit checkouts from the fixed Git inputs."""
import subprocess
import tarfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REPO = ROOT / "memo-bi-bx"
FIXTURES = ROOT / "fixtures"
BUNDLE = ROOT / "memo-mr11.bundle"
ORIGIN = "https://github.com/tetsujisugimori-coder/memo.git"
REVISIONS = {
    "472": ("2b53f2a64eacae9cd2a011822dd26da9e1f75a59", "c8eb0e3cd7e0a4ea867938cbf8e05a11092664e2"),
    "473": ("71880357178a121e9f3a80d761d20e952a32d470", "ce588ca545a171396e84081a53a00c0e68b43f3e"),
    "477": ("7d9bc0d18bdea9fec18976fe3319ff0604251538", "0474dcca0b47d0ea0e3ad98d6024e1ab831276f9"),
}
CANDIDATE = ("2cce592fc99a67d04a6d93132959a6e44014db99", "f71f70733c5e1503a0ca46324147dacc16a8a1da")
BRANCH = "lab/mr11-bi-bx"


def git(*arguments, capture=False):
    result = subprocess.run(["git", "-C", str(REPO), *map(str, arguments)],
                            check=True, text=True, stdout=subprocess.PIPE if capture else None)
    return result.stdout.strip() if capture else None


def require_revision(ref, expected):
    actual = tuple(git("show", "-s", "--format=%H %T", ref, capture=True).split())
    if actual != expected:
        raise SystemExit(f"{ref} revision mismatch. Fixed inputs must match the complete HEAD and tree.")


def main():
    if not BUNDLE.is_file():
        raise SystemExit("The fixed product bundle is missing.")
    if REPO.exists() or FIXTURES.exists():
        raise SystemExit("Use a new extracted kit directory. Existing sources were kept.")
    REPO.mkdir()
    git("init", "-b", "lab/kit-inputs")
    git("config", "core.autocrlf", "false")
    git("remote", "add", "origin", ORIGIN)
    git("fetch", "--no-tags", "origin", *(
        f"refs/pull/{number}/head:refs/lab-input/{number}" for number in REVISIONS
    ))
    for number, expected in REVISIONS.items():
        require_revision(f"refs/lab-input/{number}", expected)
    git("bundle", "verify", BUNDLE)
    git("fetch", BUNDLE, f"refs/heads/{BRANCH}:refs/heads/{BRANCH}")
    require_revision(BRANCH, CANDIDATE)
    git("switch", BRANCH)
    for number, (revision, _) in REVISIONS.items():
        destination = FIXTURES / number
        destination.mkdir(parents=True)
        file = ROOT / f"fixture-{number}.tar"
        git("archive", "--format=tar", "-o", file, revision)
        with tarfile.open(file) as archive:
            archive.extractall(destination, filter="data")


if __name__ == "__main__":
    main()
