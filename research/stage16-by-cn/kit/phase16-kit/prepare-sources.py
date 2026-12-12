"""Verify fixed browser sources and materialize them in a freshly extracted research kit."""
import subprocess
import tarfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REPO = ROOT / "memo-by-cn"
FIXTURES = ROOT / "fixtures"
BUNDLE = ROOT / "memo-mr11-by-cn.bundle"
ORIGIN = "https://github.com/tetsujisugimori-coder/memo.git"
INPUTS = {
    "472": ("2b53f2a64eacae9cd2a011822dd26da9e1f75a59", "c8eb0e3cd7e0a4ea867938cbf8e05a11092664e2"),
    "473": ("71880357178a121e9f3a80d761d20e952a32d470", "ce588ca545a171396e84081a53a00c0e68b43f3e"),
    "477": ("7d9bc0d18bdea9fec18976fe3319ff0604251538", "0474dcca0b47d0ea0e3ad98d6024e1ab831276f9"),
}
BRANCH = "lab/mr11-by-cn"
CANDIDATE = ("07ded6debd7ff860206d1fe7340bcc749b766f36", "3c065db507b1f4b4e9d12e09d7ac597031365265")


def git(*arguments, capture=False):
    result = subprocess.run(["git", "-C", str(REPO), *map(str, arguments)],
                            check=True, text=True, stdout=subprocess.PIPE if capture else None)
    return result.stdout.strip() if capture else None


def check(ref, expected):
    actual = tuple(git("show", "-s", "--format=%H %T", ref, capture=True).split())
    if actual != expected:
        raise SystemExit(f"Version mismatch for {ref}; retain this run, then obtain the fixed source.")


def main():
    if not BUNDLE.is_file():
        raise SystemExit("No fixed Memo-Nexus bundle in this extracted kit.")
    if REPO.exists() or FIXTURES.exists():
        raise SystemExit("The kit must be prepared in a new folder.")
    REPO.mkdir()
    git("init", "-b", "lab/phase16-inputs")
    git("config", "core.autocrlf", "false")
    git("remote", "add", "origin", ORIGIN)
    git("fetch", "--no-tags", "origin", *(
        f"refs/pull/{number}/head:refs/lab-input/{number}" for number in INPUTS
    ))
    for number, identity in INPUTS.items():
        check(f"refs/lab-input/{number}", identity)
    git("bundle", "verify", BUNDLE)
    git("fetch", BUNDLE, f"refs/heads/{BRANCH}:refs/heads/{BRANCH}")
    check(BRANCH, CANDIDATE)
    git("switch", BRANCH)
    for number, (revision, _) in INPUTS.items():
        destination = FIXTURES / number
        destination.mkdir(parents=True)
        archive = ROOT / f"fixture-{number}.tar"
        git("archive", "--format=tar", "-o", archive, revision)
        with tarfile.open(archive) as bundle:
            bundle.extractall(destination, filter="data")


if __name__ == "__main__":
    main()
