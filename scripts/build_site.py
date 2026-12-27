"""Build the Vue client and update its integrity manifest in the plugin."""
from hashlib import sha256
import json
from pathlib import Path
import shutil
import subprocess
import sys

root = Path(__file__).resolve().parents[1]
web = root / "web" / "optimizer"
dist = web / "dist"
plugin = root / "disc_optimizer"
site = plugin / "site"
pnpm = shutil.which("pnpm.cmd" if sys.platform == "win32" else "pnpm")
if not pnpm:
    raise SystemExit("Install pnpm before building.")
subprocess.run([pnpm, "run", "build"], cwd=web, check=True)
assets = site / "assets"
if assets.is_symlink() or assets.resolve().parent != site.resolve():
    raise SystemExit("Unexpected assets directory")
shutil.copytree(dist / "assets", assets, dirs_exist_ok=True)
shutil.copyfile(dist / "index.html", site / "index.html")
for old in assets.iterdir():
    if old.suffix in {".js", ".css"} and not (dist / "assets" / old.name).exists():
        old.unlink()
hashes = {
    file.relative_to(site).as_posix(): sha256(file.read_bytes()).hexdigest()
    for file in sorted(site.rglob("*")) if file.is_file()
}
(plugin / "site-manifest.json").write_text(
    json.dumps(hashes, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
    encoding="utf-8", newline="\n",
)
subprocess.run([sys.executable, "-I", "-B", str(plugin / "serve.py"), "--check"], check=True)
