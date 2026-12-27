#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
dest="${1:-$HOME/Applications/零一.app}"
if [[ -e "$dest" || -L "$dest" ]]; then
    echo "目标已存在，请退出旧版并将旧的应用包移入废纸篓，或指定新路径。资料库独立保留。"
    exit 1
fi
temp=$(mktemp -d -t lingyi-build)
trap 'if [[ -d "$temp" ]]; then /usr/bin/trash "$temp" || echo "请检查 $temp"; fi' EXIT
app="$temp/零一.app"
res="$app/Contents/Resources"
mkdir -p "$app/Contents/MacOS" "$res/Engine" "$res/Web" "$temp/AppIcon.iconset" "$(dirname "$dest")"
cp Info.plist "$app/Contents/"
cp Web/*.js Web/*.html Web/*.css Web/*.svg "$res/Web/"
/usr/bin/python3 SoundDesign.py "$res/Sounds"
if [[ -d Studio ]]; then
    mkdir -p "$res/Studio"
    cp Studio/*.html Studio/*.css Studio/*.js Studio/*.md "$res/Studio/"
fi
cp Engine/*.py Engine/wake.txt ../backend-plugins/jingzhao-voice/sensevoice_worker.py "$res/Engine/"
cp ../LICENSE "$res/"
/usr/bin/python3 render_core.py "$res/Web/core.html"
/usr/bin/swift Icon.swift "$temp/AppIcon.iconset" "$res"
/usr/bin/iconutil -c icns "$temp/AppIcon.iconset" -o "$res/AppIcon.icns"
/usr/bin/swiftc -swift-version 6 -target arm64-apple-macosx14.0 -O Sources/*.swift -o "$app/Contents/MacOS/LingYi"
/usr/bin/codesign --force --sign - --identifier cn.xiaosike.lingyi "$app"
/usr/bin/codesign --verify --deep --strict "$app"
mv "$app" "$dest"
echo "$dest"
