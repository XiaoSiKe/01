#!/bin/bash
set -euo pipefail
umask 077
cd "$(dirname "$0")"
home="$HOME/Library/Application Support/零一"
export ZERO_HOME="$home"

if [[ $(uname -s) != Darwin || $(uname -m) != arm64 ]]; then
    echo '需要 Apple Silicon Mac。'; exit 1
fi
/usr/bin/python3 install_bundle.py --preflight
command -v uv >/dev/null || { echo '请先安装 uv（https://docs.astral.sh/uv/）。'; exit 1; }
xcrun --find swiftc >/dev/null
mkdir -p "$home"
if [[ ! -x "$home/runtime/bin/python" ]]; then
    uv venv --python 3.12 "$home/runtime"
fi
py="$home/runtime/bin/python"
uv pip install --python "$py" -r requirements.lock
"$py" -I -B models.py
if [[ ! -f "$home/knowledge.sqlite3" ]]; then
    "$py" -I -B Engine/library01.py
fi
mkdir -p "$HOME/Applications"
stage=$(mktemp -d "$HOME/Applications/.lingyi-install.XXXXXXXX")
trap 'if [[ -d "$stage" ]]; then /usr/bin/trash "$stage" || echo "请检查 $stage"; fi' EXIT
./build.sh "$stage/零一.app"
/usr/bin/python3 install_bundle.py "$stage/零一.app"
