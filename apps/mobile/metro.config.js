// Metro for the bun workspace: Expo's defaults plus the shared rules in
// packages/mobile-kit/metro.cjs (one copy of React, React Native, React Query, zod and
// the native modules; workspace packages use the app's installed libraries).
const { getDefaultConfig } = require("expo/metro-config");
const { withWorkspace } = require("@lqz/mobile-kit/metro");

module.exports = withWorkspace(getDefaultConfig(__dirname), {
	appRoot: __dirname,
});
