import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
	resolve: { tsconfigPaths: true },
	plugins: [tailwindcss(), tanstackStart(), viteReact()],
	server: {
		// Same-origin in dev: the browser talks to :3000, which forwards /api
		// (including the WebSocket) to the Go API. The API sets its own cookies.
		proxy: {
			"/api": { target: "http://localhost:8080", ws: true },
		},
	},
});
