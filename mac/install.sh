#!/bin/bash
set -euo pipefail
umask 077
cd "$(dirname "$0")"
home="$HOME/Library/Application Support/零一"
export ZERO_HOME="$home"
target="$HOME/Applications/零一.app"
if [[ $(uname -s) != Darwin || $(uname -m) != arm64 ]]; then
    echo '需要 Apple Silicon Mac。'; exit 1
fi
if [[ -e "$target" || -L "$target" ]]; then
    echo '已经安装。更新代码时请先退出旧版，将旧的应用包移入废纸篓。请保留个人资料目录。';exit 1
fi
command -v uv >/dev/null || { echo '请先安装 uv（https://docs.astral.sh/uv/）。'; exit 1; }
xcrun --find swiftc >/dev/null
mkdir -p "$home"
if [[ ! -x "$home/runtime/bin/python" ]]; then
    uv venv --python 3.12 "$home/runtime"
fi
py="$home/runtime/bin/python"
uv pip install --python "$py" -r requirements.lock
"$py" -I -B models.py
"$py" -I -B Engine/library01.py
./build.sh "$target"
echo "完成。请打开 $target"
