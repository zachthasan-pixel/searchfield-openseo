"""Build a complete self-host kit from the studio and the pinned OpenSEO revision."""
from pathlib import Path
import subprocess
import sys
import zipfile

ROOT = Path(__file__).resolve().parents[1]
REVISION = "956421868597ed5abc68407232e735da55744545"
CONFIG = [".env.example", "compose.yaml", "compose.build.yaml", "configure.sh",
          "studio-nginx.conf", "OPEN-SEO-LICENSE.txt", "README.md"]

def main():
    upstream = Path(sys.argv[1]).resolve()
    source = subprocess.check_output(["git", "-C", str(upstream), "archive", "--format=tar.gz", REVISION])
    destination = ROOT / "dist/downloads/searchfield-self-host.zip"
    destination.parent.mkdir(exist_ok=True)
    subprocess.run([sys.executable, str(ROOT / "scripts/package-repo.py")], check=True)
    temp = destination.with_suffix(".new")
    with zipfile.ZipFile(temp, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as kit:
        for name in CONFIG:
            kit.write(ROOT / "self-host" / name, "SearchfieldSEO/" + name)
        for name in ["searchfield-repository.zip", "README.md"]:
            kit.write(destination.parent / name, "SearchfieldSEO/studio/downloads/" + name)
        for asset in sorted((ROOT / "dist/assets").iterdir()):
            if asset.is_file():
                kit.write(asset, "SearchfieldSEO/studio/assets/" + asset.name)
        for page in sorted((ROOT / "dist").glob("*.html")):
            text = page.read_text().replace('<html lang="en">', '<html lang="en" data-backend="same-origin">')
            text = text.replace('href="./downloads/searchfield-self-host.zip" download="SearchfieldSEO-self-host.zip"', 'href="/"').replace("Download self-host kit", "Open live platform")
            kit.writestr("SearchfieldSEO/studio/" + page.name, text)
        for name in ["audit-source.mjs", "build-pages.py", "terrain.py", "render-tour.py"]:
            kit.write(ROOT / "scripts" / name, "SearchfieldSEO/studio-source/" + name)
        kit.write(ROOT / "DESIGN.md", "SearchfieldSEO/studio-source/DESIGN.md")
        kit.writestr("SearchfieldSEO/OpenSEO-source.tar.gz", source, compress_type=zipfile.ZIP_STORED)
    with zipfile.ZipFile(temp) as kit:
        if kit.testzip():
            raise ValueError("Kit failed its integrity check")
    temp.replace(destination)
    print(f"{destination.name}: {destination.stat().st_size:,} bytes")

if __name__ == "__main__":
    main()
