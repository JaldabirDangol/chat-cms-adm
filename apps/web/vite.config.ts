import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
	// Server-only settings (Mino URL/token, SITE_URL, SITE_ENV) from apps/web/.env into process.env for
	// server functions. Real environment variables win. Never exposed to the client:
	// only VITE_-prefixed variables are.
	for (const [key, value] of Object.entries(
		loadEnv(mode, process.cwd(), ["MINO_", "SITE_"]),
	)) {
		process.env[key] ??= value;
	}
	return {
		resolve: {
			tsconfigPaths: true,
			// The shared packages (packages/chat-*) are linked TypeScript source with
			// their own node_modules; make sure there is exactly one copy of these.
			dedupe: ["react", "react-dom", "@tanstack/react-query", "zod"],
		},
		plugins: [tailwindcss(), tanstackStart(), viteReact()],
		server: {
			// Same-origin in dev: the browser talks to :3000, which forwards /api
			// (including the WebSocket) to the Go API. The API sets its own cookies.
			proxy: {
				"/api": { target: "http://localhost:8080", ws: true },
			},
		},
	};
});
