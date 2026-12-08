#!/usr/bin/env bash
# Builds a signed release APK of one app (docs/OPERATIONS.md "Android APKs").
#
#   LQZ_API_URL=https://api.example.com LQZ_SITE_URL=https://example.com \
#     scripts/build-apk.sh customer|team
#
# LQZ_ALLOW_HTTP=1 allows http:// addresses (test builds on the local Wi-Fi only).
# The signing key is ~/.lqz-keys/lqz-<app>.jks with its password in lqz-<app>.pass; the first
# run creates both. BACK THEM UP: an update must be signed with the same key, or phones refuse
# it. Output: dist/apk/lqz-<app>-<version>.apk
set -euo pipefail
cd "$(dirname "$0")/.."

app="${1:-}"
case "$app" in
	customer) dir=apps/mobile ;;
	team) dir=apps/mobile-admin ;;
	*) echo "usage: $0 customer|team" >&2; exit 2 ;;
esac
: "${LQZ_API_URL:?set LQZ_API_URL (the API address the app will use)}"
: "${LQZ_SITE_URL:?set LQZ_SITE_URL (the website address the app will use)}"
for url in "$LQZ_API_URL" "$LQZ_SITE_URL"; do
	if [[ "$url" == http://* && "${LQZ_ALLOW_HTTP:-}" != "1" ]]; then
		echo "$url is not https. Set LQZ_ALLOW_HTTP=1 for a local test build." >&2
		exit 2
	fi
done

keys="$HOME/.lqz-keys"
store="$keys/lqz-$app.jks"
pass_file="$keys/lqz-$app.pass"
export JAVA_HOME="${JAVA_HOME:-/usr/lib/jvm/java-17-openjdk-amd64}"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}"
if [[ ! -f "$store" ]]; then
	mkdir -p "$keys" && chmod 700 "$keys"
	(umask 077 && head -c 24 /dev/urandom | base64 | tr -d '/+=' > "$pass_file")
	"$JAVA_HOME/bin/keytool" -genkeypair -keystore "$store" -alias "lqz-$app" \
		-keyalg RSA -keysize 4096 -validity 10000 \
		-storepass "$(cat "$pass_file")" -keypass "$(cat "$pass_file")" \
		-dname "CN=LQZ $app app" >/dev/null
	chmod 600 "$store"
	echo "Created signing key $store (password in $pass_file). Back up both now."
fi

export LQZ_STORE_FILE="$store" LQZ_KEY_ALIAS="lqz-$app"
LQZ_STORE_PASSWORD="$(cat "$pass_file")"
export LQZ_STORE_PASSWORD
export EXPO_PUBLIC_API_URL="$LQZ_API_URL" EXPO_PUBLIC_SITE_URL="$LQZ_SITE_URL"
export NODE_ENV=production

version="$(bun -e "console.log(require('./$dir/app.json').expo.version)")"
(cd "$dir" && bunx expo prebuild --platform android --no-install --clean >/dev/null)
(cd "$dir/android" && ./gradlew :app:assembleRelease -PreactNativeArchitectures="${ANDROID_ABI:-arm64-v8a}" -q)

mkdir -p dist/apk
out="dist/apk/lqz-$app-$version.apk"
cp "$dir/android/app/build/outputs/apk/release/app-release.apk" "$out"
"$ANDROID_HOME/build-tools/$(ls "$ANDROID_HOME/build-tools" | sort -V | tail -1)/apksigner" verify --print-certs "$out" | head -3
echo "Built $out ($(du -h "$out" | cut -f1)) for API $LQZ_API_URL"
