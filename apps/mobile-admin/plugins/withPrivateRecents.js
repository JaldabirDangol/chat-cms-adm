// Android's app switcher takes its preview before JavaScript can draw the lock cover
// (src/lock/AppLock.tsx), so customer messages could show there. Android 13+ can turn the
// preview off per activity; unlike FLAG_SECURE this still allows normal screenshots.
// Older versions only have the JavaScript cover.
const { withMainActivity } = require("expo/config-plugins");

const CALL = `    if (android.os.Build.VERSION.SDK_INT >= 33) {
      setRecentsScreenshotEnabled(false)
    }`;

module.exports = function withPrivateRecents(config) {
	return withMainActivity(config, (mod) => {
		const source = mod.modResults.contents;
		if (source.includes("setRecentsScreenshotEnabled")) return mod;
		const next = source.replace(
			/^(\s*super\.onCreate\(.*\))$/m,
			(line) => `${line}\n${CALL}`,
		);
		if (next === source) {
			throw new Error("withPrivateRecents: super.onCreate not found");
		}
		mod.modResults.contents = next;
		return mod;
	});
};
