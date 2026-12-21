#!/bin/zsh
set -eu
cd "${0:A:h}"
DEST="${1:-$PWD/Boardform.app}"
M="$DEST/Contents/MacOS"
R="$DEST/Contents/Resources"
mkdir -p "$R/ui" "$M"
cp Info.plist "$DEST/Contents/"
cp ui/* "$R/ui/"
if [[ -f Boardform.icns ]];then cp Boardform.icns "$R/";fi
args=(-target arm64-apple-macosx14.0)
if [[ ${QA:-} == 1 ]];then args+=(-D QA);else args+=(-O);fi
swiftc $args main.swift BoardStorage.swift AgentRunner.swift BoardBridge.swift Capture.swift Transfer.swift -o "$M/Boardform"
codesign --force --sign - "$DEST"
