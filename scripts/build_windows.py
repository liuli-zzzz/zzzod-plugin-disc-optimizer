"""Package the standalone Windows app from the same site used by the plugin."""
import hashlib
from importlib.metadata import distribution
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parents[1]
PLUGIN = ROOT / "disc_optimizer"
OUT = ROOT / "dist"
NAME = "驱动盘优化器"


def read(name: str) -> str:
    return (PLUGIN / name).read_text(encoding="utf-8")


def build() -> None:
    if sys.platform != "win32" or sys.maxsize <= 2**32 or "AMD64" not in sys.version.upper():
        raise SystemExit("Use 64-bit Windows Python.")
    installer = distribution("PyInstaller")
    version = json.loads(read("plugin.json"))["version"]
    result = OUT / f"DiscOptimizer-Windows-x64-v{version}.zip"
    OUT.mkdir(exist_ok=True)
    with TemporaryDirectory(prefix="disc-standalone-") as work:
        temp = Path(work)
        app = temp / NAME
        app.mkdir()
        for name in ("serve.py", "LICENSE", "site-manifest.json", "攻略选盘与强化顺序.md"):
            shutil.copyfile(PLUGIN / name, app / name)
        # Copy exactly the files listed in the release manifest.
        for name in json.loads(read("site-manifest.json")):
            src = PLUGIN / "site" / name
            if not src.resolve().is_relative_to((PLUGIN / "site").resolve()) or src.is_symlink():
                raise ValueError(name)
            dst = app / "site" / src.resolve().relative_to((PLUGIN / "site").resolve())
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(src, dst)
        licenses = app / "licenses"
        licenses.mkdir()
        for path in (PLUGIN / "licenses").glob("*.txt"):
            shutil.copyfile(path, licenses / path.name)
        shutil.copyfile(Path(sys.base_prefix) / "LICENSE.txt", licenses / "Python.txt")
        copying = next(p for p in installer.files or [] if p.name == "COPYING.txt")
        shutil.copyfile(installer.locate_file(copying), licenses / "PyInstaller.txt")
        shutil.copyfile(PLUGIN / "scanner/LICENSE", licenses / "scanner-GPL-3.0.txt")
        notes = read("NOTICE.md").replace("(scanner/LICENSE)", "(licenses/scanner-GPL-3.0.txt)")
        notes = notes.replace("新增素材及模板", "新增图像")
        notes += f"\n- [CPython {sys.version.split()[0]}](licenses/Python.txt)\n"
        notes += f"- [PyInstaller {installer.version} 及例外条款](licenses/PyInstaller.txt)\n"
        (app / "NOTICE.md").write_text(notes, encoding="utf-8")
        assets = {k: v for k, v in json.loads(read("ASSETS.json")).items()
                  if (app / "site/game-data/icons" / k).is_file()}
        (app / "ASSETS.json").write_text(json.dumps(assets, ensure_ascii=False, indent=2), encoding="utf-8")
        shutil.copyfile(ROOT / "docs/windows.md", app / "使用说明.md")
        subprocess.run([
            sys.executable, "-I", "-B", "-m", "PyInstaller", "--onefile", "--console",
            "--noupx", "--name", "DiscOptimizer", "--log-level", "WARN",
            "--distpath", work, "--workpath", str(temp / "work"), "--specpath", work,
            str(app / "serve.py")
        ], cwd=work, check=True, env={**os.environ, "PYINSTALLER_CONFIG_DIR": str(temp / "cache")})
        exe = app / "启动驱动盘优化器.exe"
        (temp / "DiscOptimizer.exe").rename(exe)
        subprocess.run([exe, "--check"], check=True, cwd=work)
        archive = temp / result.name
        with ZipFile(archive, "w", ZIP_DEFLATED, compresslevel=9) as z:
            for path in sorted(app.rglob("*")):
                if path.is_file():
                    z.write(path, path.relative_to(temp).as_posix())
        shutil.copyfile(archive, result)
    print(hashlib.sha256(result.read_bytes()).hexdigest(), result)


if __name__ == "__main__":
    build()
