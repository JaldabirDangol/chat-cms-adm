// Release builds of both Android apps (scripts/build-apk.sh, docs/OPERATIONS.md "Android APKs").
// - Signs `release` with the app's own key when LQZ_STORE_FILE etc. are set at build time
//   (never in git: the key and its password live in ~/.lqz-keys); otherwise Expo's debug key,
//   as before.
// - LQZ_ALLOW_HTTP=1 at prebuild: allows plain http:// to the server. Only for test builds
//   against a laptop on the local Wi-Fi; real builds talk https only.
// Takes expo/config-plugins from the app (this file is outside both apps, where it can't be
// resolved): require("../../scripts/expo/withReleaseBuild")(require("expo/config-plugins")).

const SIGNING = `
        release {
            if (System.getenv("LQZ_STORE_FILE")) {
                storeFile file(System.getenv("LQZ_STORE_FILE"))
                storePassword System.getenv("LQZ_STORE_PASSWORD")
                keyAlias System.getenv("LQZ_KEY_ALIAS")
                keyPassword System.getenv("LQZ_STORE_PASSWORD")
            }
        }`;

module.exports = ({ withAndroidManifest, withAppBuildGradle }) => function withReleaseBuild(config) {
	config = withAppBuildGradle(config, (mod) => {
		let src = mod.modResults.contents;
		if (!src.includes("LQZ_STORE_FILE")) {
			const signing = src.replace(
				/(signingConfigs\s*\{\s*\n\s*debug\s*\{[^}]*\})/,
				`$1${SIGNING}`,
			);
			const release = signing.replace(
				/(buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?)signingConfig signingConfigs\.debug/,
				'$1signingConfig System.getenv("LQZ_STORE_FILE") ? signingConfigs.release : signingConfigs.debug',
			);
			if (signing === src || release === signing) {
				throw new Error("withReleaseBuild: signing blocks not found in app/build.gradle");
			}
			src = release;
		}
		mod.modResults.contents = src;
		return mod;
	});
	if (process.env.LQZ_ALLOW_HTTP === "1") {
		config = withAndroidManifest(config, (mod) => {
			const app = mod.modResults.manifest.application?.[0];
			if (app) app.$["android:usesCleartextTraffic"] = "true";
			return mod;
		});
	}
	return config;
};
