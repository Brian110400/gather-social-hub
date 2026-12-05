#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

echo "→ Building Gather web bundle..."
npm run build

echo "→ Syncing built web assets into android/app/src/main/assets/..."
ASSETS_DIR="$ROOT_DIR/android/app/src/main/assets"
rm -rf "$ASSETS_DIR"
mkdir -p "$ASSETS_DIR"
cp -R "$ROOT_DIR/dist/"* "$ASSETS_DIR/"

echo "→ Compiling Android APK with Gradle..."
cd "$ROOT_DIR/android"
gradle assembleRelease --no-daemon

APK_SRC="$ROOT_DIR/android/app/build/outputs/apk/release/app-release.apk"
APK_OUT="$ROOT_DIR/gather-social-hub.apk"
cp "$APK_SRC" "$APK_OUT"

echo "✓ Built installable APK: $APK_OUT ($(du -h "$APK_OUT" | cut -f1))"
