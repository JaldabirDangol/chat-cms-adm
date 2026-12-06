#!/usr/bin/env bash
# Run the customer app on a USB-connected Android phone against the local stack.
# Start `bun run dev:all` (API :8080, website :3000, inbox :3001) first.
#
# `adb reverse` makes localhost on the phone reach this computer, so the app uses the
# same http://localhost addresses as the browser (and Google's registered localhost
# callback). Then Metro serves the app's JavaScript on :8081.
# The app itself must be installed once (and after native changes): bun run android:mobile
set -eu
cd "$(dirname "$0")/.."

ADB="${ANDROID_HOME:-$HOME/Android/Sdk}/platform-tools/adb"
if ! "$ADB" get-state >/dev/null 2>&1; then
	echo "No Android device found. Plug in the phone with USB debugging on, then check: adb devices" >&2
	exit 1
fi
# 1338 = Mino: the CMS JSON carries absolute Mino image URLs (game pictures).
for port in 8081 8080 3000 3001 1338; do
	"$ADB" reverse "tcp:$port" "tcp:$port" >/dev/null
done
echo "Phone localhost → this computer on 8081 (Metro), 8080 (API), 3000 (website), 3001 (inbox), 1338 (Mino images)."

cd apps/mobile
exec bunx expo start --localhost --port 8081
