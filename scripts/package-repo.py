"""Create the portable studio source archive from project files."""
from pathlib import Path
import shutil
import zipfile

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / "dist/downloads"
CONFIG = (".env.example", "compose.yaml", "compose.build.yaml", "configure.sh",
          "studio-nginx.conf", "OPEN-SEO-LICENSE.txt", "README.md")
GITIGNORE = ".env\n.env.*\n!.env.example\nnode_modules/\n__pycache__/\n.DS_Store\ndist/downloads/\n.cache/\n"


def build():
    DEST.mkdir(exist_ok=True)
    temp = DEST / "searchfield-repository.new"
    paths = [ROOT / name for name in ("README.md", "LICENSE", "DESIGN.md", "package.json", "package-lock.json", "wrangler.jsonc")]
    paths.extend((ROOT / "server").glob("*.mjs"))
    paths.extend((ROOT / "dist").glob("*.html"))
    paths.extend((ROOT / "dist/assets").iterdir())
    for glob in ("*.py", "*.mjs", "query-to-brief-emily.mp3"):
        paths.extend((ROOT / "scripts").glob(glob))
    paths.extend(ROOT / "self-host" / name for name in CONFIG)
    with zipfile.ZipFile(temp, "w", zipfile.ZIP_DEFLATED) as output:
        for path in sorted(paths):
            if path.is_file():
                output.write(path, "SearchfieldSEO/" + path.relative_to(ROOT).as_posix())
        output.writestr("SearchfieldSEO/.gitignore", GITIGNORE)
    with zipfile.ZipFile(temp) as output:
        if output.testzip():
            raise ValueError("Source archive failed verification")
    temp.replace(DEST / "searchfield-repository.zip")
    shutil.copyfile(ROOT / "README.md", DEST / "README.md")


if __name__ == "__main__":
    build()
