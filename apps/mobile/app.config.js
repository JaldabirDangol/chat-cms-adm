// app.json plus Firebase when its file is there. google-services.json comes from the Firebase
// console (docs/OPERATIONS.md "Push notifications") and is not in git; a build without it
// works, but gets no push while the app is closed.
const { existsSync } = require("node:fs");
const { join } = require("node:path");

const FILE = "google-services.json";

module.exports = ({ config }) =>
	existsSync(join(__dirname, FILE))
		? {
				...config,
				android: { ...config.android, googleServicesFile: `./${FILE}` },
			}
		: config;
