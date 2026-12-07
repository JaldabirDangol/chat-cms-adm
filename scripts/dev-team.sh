#!/usr/bin/env bash
# Run the team app (LQZ Team) on a USB-connected Android phone against the local stack.
# Start `bun run dev:all` (API :8080, website :3000, inbox :3001) first.
#
# Same idea as dev-mobile.sh; Metro is on :8082 so both apps can run side by side.
# The app itself must be installed once (and after native changes): bun run android:team
set -eu
cd "$(dirname "$0")/.."

ADB="${ANDROID_HOME:-$HOME/Android/Sdk}/platform-tools/adb"
if ! "$ADB" get-state >/dev/null 2>&1; then
	echo "No Android device found. Plug in the phone with USB debugging on, then check: adb devices" >&2
	exit 1
fi
for port in 8082 8080 3000; do
	"$ADB" reverse "tcp:$port" "tcp:$port" >/dev/null
done
echo "Phone localhost → this computer on 8082 (Metro), 8080 (API), 3000 (website: game names)."

cd apps/mobile-admin
exec bunx expo start --localhost --port 8082
