// app.json plus Firebase when its file is there, plus release signing. google-services.json comes from the Firebase
// console (docs/OPERATIONS.md "Push notifications") and is not in git; a build without it
// works, but gets no push while the app is closed.
const { existsSync } = require("node:fs");
const { join } = require("node:path");

const FILE = "google-services.json";

// Release signing and test-build options (scripts/expo/withReleaseBuild.js).
const withReleaseBuild = require("../../scripts/expo/withReleaseBuild")(
	require("expo/config-plugins"),
);

module.exports = ({ config }) =>
	withReleaseBuild(
		existsSync(join(__dirname, FILE))
			? {
					...config,
					android: { ...config.android, googleServicesFile: `./${FILE}` },
				}
			: config,
	);
