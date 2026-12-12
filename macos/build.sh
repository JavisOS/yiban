#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p dist/macos
stage=$(mktemp -d "${TMPDIR:-/private/tmp}/yiban-build.XXXXXXXX")
trap 'rm -r -- "$stage"' EXIT
version=$(/usr/libexec/PlistBuddy -c 'Print CFBundleShortVersionString' macos/Info.plist)
if [[ ! "$version" =~ ^[0-9]+(\.[0-9]+){1,2}$ ]]; then
  printf 'Invalid CFBundleShortVersionString.\n' >&2
  exit 1
fi
artifact="ClaudeYiban-$version-macOS-arm64"
image="$stage/image"
app="$image/Claude译伴.app"
contents="$app/Contents"
resources="$contents/Resources"
icons="$stage/AppIcon.iconset"
sparkle="$stage/sparkle"
mkdir -p "$contents/MacOS" "$contents/Frameworks" "$resources" "$icons" "$sparkle"

sparkle_version=2.10.1
sparkle_checksum=1a856d2a9edb8e628de88121d7be04cf0e2167f8641650b78fca00b14244cf27
archive="${YIBAN_SPARKLE_ARCHIVE:-}"
if [[ -z "$archive" ]]; then
  archive="$stage/Sparkle-$sparkle_version.tar.xz"
  /usr/bin/curl --fail --silent --show-error --location \
    --proto '=https' --proto-redir '=https' --connect-timeout 15 --max-time 90 \
    "https://github.com/sparkle-project/Sparkle/releases/download/$sparkle_version/Sparkle-$sparkle_version.tar.xz" \
    --output "$archive"
fi
checksum=$(/usr/bin/shasum -a 256 < "$archive")
if [[ "${checksum%% *}" != "$sparkle_checksum" ]]; then
  printf 'Sparkle %s archive SHA-256 does not match.\n' "$sparkle_version" >&2
  exit 1
fi
/usr/bin/tar -xf "$archive" -C "$sparkle" Sparkle.framework LICENSE
/usr/bin/codesign --verify --deep --strict "$sparkle/Sparkle.framework"
/usr/bin/ditto "$sparkle/Sparkle.framework" "$contents/Frameworks/Sparkle.framework"
cp "$sparkle/LICENSE" "$resources/Sparkle-LICENSE.txt"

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
xcrun swiftc -parse-as-library -target arm64-apple-macos15.0 -O \
  -F "$sparkle" -framework Sparkle -Xlinker -rpath -Xlinker '@executable_path/../Frameworks' \
  macos/App.swift macos/DesktopUpdates.swift -o "$contents/MacOS/ClaudeYiban"
xattr -cr "$app"
codesign --force --sign - "$app"
codesign --verify --strict --deep "$app"

/usr/bin/ditto -c -k --norsrc --keepParent "$app" "$stage/$artifact.zip"
ln -s /Applications "$image/Applications"
hdiutil create -quiet -volname Claude译伴 -srcfolder "$image" -format UDZO -fs HFS+ "$stage/$artifact.dmg"
hdiutil verify -quiet "$stage/$artifact.dmg"
mv "$stage/$artifact.zip" "$stage/$artifact.dmg" dist/macos/
printf '已生成 dist/macos/%s.zip 和 dist/macos/%s.dmg\n' "$artifact" "$artifact"
