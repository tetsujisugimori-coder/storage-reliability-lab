"""Run a fixed protected launcher with local DevTools for a synthetic-only regression test."""
import importlib
from pathlib import Path
import sys
from threading import Thread
from time import sleep


root = Path(sys.argv[1]).resolve(strict=True)
if not root.is_relative_to(Path(__file__).resolve().parent):
    raise SystemExit("The test launcher only accepts a stage22-fi extraction.")
sys.path.insert(0, str(root))
launcher = importlib.import_module("launch-trial")
original_start = launcher.subprocess.Popen


def test_start(command, **kwargs):
    process = original_start([
        *command, "--remote-debugging-port=0", "--remote-debugging-address=127.0.0.1",
        "--enable-logging=stderr",
    ], **kwargs)
    def stop_test_child():
        while process.poll() is None:
            if (root / ".stop-fi-child").is_file():
                process.terminate()
                return
            sleep(0.15)
    Thread(target=stop_test_child, daemon=True).start()
    return process


launcher.subprocess.Popen = test_start
extra = sys.argv[2:]
if extra not in ([], ["--offline-restart"]):
    raise SystemExit("Unsupported synthetic startup mode.")
sys.argv = [str(root / "launch-trial.py"), "--protected-origin", *extra]
launcher.main()
