#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p dist/macos
stage=$(mktemp -d dist/macos/build.XXXXXXXX)
trap 'rm -r "$stage"' EXIT
image="$stage/image"
app="$image/Claude译伴.app"
contents="$app/Contents"
resources="$contents/Resources"
icons="$stage/AppIcon.iconset"
mkdir -p "$contents/MacOS" "$resources" "$icons"
cp macos/Info.plist "$contents/"
cp LICENSE "$resources/"
node macos/assets.mjs "$resources/UI"

sips -s format png macos/Icon.svg --out "$stage/Icon.png" >/dev/null
for size in 16 32 128 256 512; do
  double=$((size * 2))
  sips -z "$size" "$size" "$stage/Icon.png" --out "$icons/icon_${size}x${size}.png" >/dev/null
  sips -z "$double" "$double" "$stage/Icon.png" --out "$icons/icon_${size}x${size}@2x.png" >/dev/null
done
iconutil -c icns "$icons" -o "$resources/AppIcon.icns"
swiftc -parse-as-library -target arm64-apple-macos15.0 -O macos/App.swift -o "$contents/MacOS/ClaudeYiban"
codesign --force --sign - "$app"
codesign --verify --strict --deep "$app"
ln -s /Applications "$image/Applications"
hdiutil create -quiet -volname Claude译伴 -srcfolder "$image" -format UDZO -fs HFS+ "$stage/Claude译伴.dmg"
hdiutil verify -quiet "$stage/Claude译伴.dmg"
mv "$stage/Claude译伴.dmg" dist/macos/Claude译伴.dmg
echo "已生成 dist/macos/Claude译伴.dmg"
