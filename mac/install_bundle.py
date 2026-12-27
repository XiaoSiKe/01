"""Install one signed bundle without replacing user data or interrupting a running Mac session."""
import ctypes
import os
from pathlib import Path
import plistlib
import subprocess
import sys

TARGET = Path.home() / "Applications/零一.app"
IDENTITY = "cn.xiaosike.lingyi"


def identify(app):
    if app.is_symlink() or not app.is_dir():
        raise SystemExit(f"路径不是零一应用包，已保留原件。{app}")
    with (app / "Contents/Info.plist").open("rb") as f:
        info = plistlib.load(f)
    if info.get("CFBundleIdentifier") != IDENTITY or info.get("CFBundleExecutable") != "LingYi":
        raise SystemExit(f"应用身份不符，已保留原件。{app}")
    subprocess.run(["/usr/bin/codesign", "--verify", "--deep", "--strict", str(app)], check=True)


def preflight():
    if subprocess.run(["/usr/bin/pgrep", "-x", "LingYi"], stdout=subprocess.DEVNULL).returncode != 1:
        raise SystemExit("请先用 ⌘Q 退出零一，资料库和偏好会保留。")
    if os.path.lexists(TARGET):
        identify(TARGET)


def swap(a, b):
    # RENAME_SWAP exchanges both names atomically on the same volume.
    rename = ctypes.CDLL(None, use_errno=True).renamex_np
    rename.argtypes = (ctypes.c_char_p, ctypes.c_char_p, ctypes.c_uint)
    rename.restype = ctypes.c_int
    if rename(os.fsencode(a), os.fsencode(b), 0x00000002):
        error = ctypes.get_errno()
        raise OSError(error, os.strerror(error))


def install(staged):
    if staged.name != TARGET.name or staged.resolve() == TARGET.resolve():
        raise SystemExit("需要独立构建的零一应用包。")
    identify(staged)
    resources = staged / "Contents/Resources"
    for part in ("Web/index.html", "Web/city.js", "Web/journey.js", "Studio/index.html",
                 "Engine/listen.py", "Engine/assistant01.py", "Engine/speak01.py",
                 "Sounds/wake.wav", "Sounds/power.wav", "Sounds/fire.wav", "Sounds/snow.wav", "Sounds/sky.wav", "MenuMarkTemplate.png", "AppIcon.icns"):
        if not (resources/part).is_file():
            raise SystemExit(f"构建缺少 {part}，未更改原安装。")
    TARGET.parent.mkdir(parents=True,exist_ok=True)
    preflight()
    if TARGET.exists():
        swap(staged,TARGET)
        try:
            identify(TARGET)
        except BaseException:
            swap(staged,TARGET)
            raise
        # The caller owns the staging directory and trashes it after installation.
    else:
        staged.rename(TARGET)
    print(f"已安装 {TARGET}")


if __name__ == "__main__":
    if sys.argv[1:] == ["--preflight"]:
        preflight()
    elif len(sys.argv) == 2:
        install(Path(sys.argv[1]))
    else:
        raise SystemExit("请使用 bash mac/install.sh 安装或升级。")
