"""Build the project's downloadable self-host kit from the pinned OpenSEO source."""
from pathlib import Path
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
UPSTREAM = "https://github.com/every-app/open-seo.git"
REVISION = "956421868597ed5abc68407232e735da55744545"

if __name__ == "__main__":
    with tempfile.TemporaryDirectory(prefix="searchfield-upstream-") as work:
        subprocess.run(["git", "init", "--quiet", work], check=True)
        subprocess.run(
            ["git", "-C", work, "fetch", "--depth=1", UPSTREAM, REVISION],
            check=True,
        )
        subprocess.run(
            [sys.executable, str(ROOT / "scripts/package-kit.py"), work], check=True
        )
