import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import metro from "./metro.cjs";

const { classify, withWorkspace, SINGLETONS } = metro as {
	classify: (a: {
		appRoot: string;
		origin: string;
		moduleName: string;
	}) => "default" | "app" | "app-first";
	withWorkspace: (
		config: { resolver: { resolveRequest?: unknown } },
		options: { appRoot: string },
	) => {
		resolver: {
			resolveRequest: (
				context: { originModulePath: string; resolveRequest: Resolve },
				moduleName: string,
				platform: string,
			) => unknown;
		};
	};
	SINGLETONS: string[];
};
type Resolve = (
	context: { originModulePath: string },
	moduleName: string,
	platform: string,
) => unknown;

const repo = "/repo";
const app = join(repo, "apps/mobile");
const kit = join(repo, "packages/mobile-kit/src/chat/ChatThread.tsx");
const store = join(
	repo,
	"node_modules/.bun/@legendapp+list@3/node_modules/x.js",
);

describe("metro workspace rules", () => {
	test("the app's own files resolve normally", () => {
		expect(
			classify({
				appRoot: app,
				origin: join(app, "App.tsx"),
				moduleName: "react",
			}),
		).toBe("default");
	});

	test("singletons come from the app, from packages and libraries alike", () => {
		for (const origin of [kit, store]) {
			expect(classify({ appRoot: app, origin, moduleName: "react" })).toBe(
				"app",
			);
			expect(
				classify({ appRoot: app, origin, moduleName: "react/jsx-runtime" }),
			).toBe("app");
			expect(
				classify({
					appRoot: app,
					origin,
					moduleName: "react-native-reanimated",
				}),
			).toBe("app");
		}
		expect(SINGLETONS).toContain("react-native");
	});

	test("bare imports in workspace sources prefer the app's copy", () => {
		expect(
			classify({ appRoot: app, origin: kit, moduleName: "expo-haptics" }),
		).toBe("app-first");
	});

	test("libraries' own non-singleton deps and relative imports are untouched", () => {
		expect(
			classify({ appRoot: app, origin: store, moduleName: "lodash" }),
		).toBe("default");
		expect(classify({ appRoot: app, origin: kit, moduleName: "./rows" })).toBe(
			"default",
		);
	});

	test("a sibling directory with the same prefix is not the app", () => {
		expect(
			classify({
				appRoot: app,
				origin: join(repo, "apps/mobile-admin/App.tsx"),
				moduleName: "react",
			}),
		).toBe("app");
	});

	test("withWorkspace re-targets the origin, with fallback for app-first", () => {
		const calls: [string, string][] = [];
		const resolveRequest: Resolve = (ctx, name) => {
			calls.push([ctx.originModulePath, name]);
			if (name === "only-in-kit" && ctx.originModulePath.startsWith(app)) {
				throw new Error("not found");
			}
			return { type: "sourceFile", filePath: name };
		};
		const config = withWorkspace({ resolver: {} }, { appRoot: app });
		const ctx = { originModulePath: kit, resolveRequest };
		config.resolver.resolveRequest(ctx, "react", "android");
		config.resolver.resolveRequest(ctx, "only-in-kit", "android");
		config.resolver.resolveRequest(ctx, "./rows", "android");
		const entry = join(app, "index.ts");
		expect(calls).toEqual([
			[entry, "react"],
			[entry, "only-in-kit"],
			[kit, "only-in-kit"],
			[kit, "./rows"],
		]);
	});
});
