// Metro for an Expo app in this bun workspace (apps/mobile, apps/mobile-admin).
// Expo (SDK 52+) already watches the monorepo and resolves workspace packages; this adds
// the two rules the apps need. Node only (required from metro.config.js).
const path = require("node:path");

// Libraries that break when two copies end up in one bundle: two Reacts fail with
// "Invalid hook call", React Native requires the exact React it ships with, and native
// modules (Reanimated, worklets, safe area) must be the copy the app autolinks.
const SINGLETONS = [
	"react",
	"react-native",
	"@tanstack/react-query",
	"zod",
	"react-native-reanimated",
	"react-native-worklets",
	"react-native-safe-area-context",
];

const isBare = (name) =>
	!name.startsWith(".") && !name.startsWith("/") && !path.isAbsolute(name);

const matches = (list, name) =>
	list.some((pkg) => name === pkg || name.startsWith(`${pkg}/`));

/**
 * How to resolve `moduleName` imported from `origin`:
 * - "default": as Metro would (the app's own source files, relative imports).
 * - "app": as if imported from the app (singletons, from anywhere outside the app's source).
 * - "app-first": from the app, falling back to the default (bare imports in workspace
 *   packages' source, e.g. mobile-kit's expo-haptics: the app's installed, autolinked copy
 *   wins over the package's dev copy).
 */
function classify({ appRoot, origin, moduleName, singletons = SINGLETONS }) {
	if (!isBare(moduleName)) return "default";
	const sep = path.sep;
	const inNodeModules = origin.includes(`${sep}node_modules${sep}`);
	const inApp = origin.startsWith(appRoot + sep) && !inNodeModules;
	if (inApp) return "default";
	if (matches(singletons, moduleName)) return "app";
	return inNodeModules ? "default" : "app-first";
}

/**
 * Apply the workspace rules to an Expo Metro config.
 *
 * @param config   result of `getDefaultConfig(appRoot)`
 * @param options  `{ appRoot, entry = "index.ts", singletons }`
 */
function withWorkspace(config, options) {
	const appRoot = options.appRoot;
	const singletons = options.singletons ?? SINGLETONS;
	const appEntry = path.join(appRoot, options.entry ?? "index.ts");
	const upstream = config.resolver.resolveRequest;

	config.resolver.resolveRequest = (context, moduleName, platform) => {
		const resolve = upstream ?? context.resolveRequest;
		const how = classify({
			appRoot,
			origin: context.originModulePath,
			moduleName,
			singletons,
		});
		const fromApp = { ...context, originModulePath: appEntry };
		if (how === "app") return resolve(fromApp, moduleName, platform);
		if (how === "app-first") {
			try {
				return resolve(fromApp, moduleName, platform);
			} catch {
				return resolve(context, moduleName, platform);
			}
		}
		return resolve(context, moduleName, platform);
	};
	return config;
}

module.exports = { withWorkspace, classify, SINGLETONS };
