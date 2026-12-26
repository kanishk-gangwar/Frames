#!/bin/bash
# Builds "LightCraft Frames.app" into ./build. Needs only Xcode's command line tools.
set -euo pipefail
cd "$(dirname "$0")"
APP="build/LightCraft Frames.app/Contents"
rm -rf "build/LightCraft Frames.app"
mkdir -p "$APP/MacOS" "$APP/Resources/web"
cp -R web/* "$APP/Resources/web/"
cp app/Info.plist "$APP/"
cp app/icon.icns "$APP/Resources/"
swiftc -O -swift-version 5 -target arm64-apple-macosx14.0 app/*.swift -o "$APP/MacOS/LightCraft Frames"
codesign --force -s - "build/LightCraft Frames.app"
echo "Built build/LightCraft Frames.app"
