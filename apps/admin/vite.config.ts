import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const DEV_HOST = "127.0.0.1:3001";

/**
 * Dev only: send http://localhost:3001 (or any other alias) to http://127.0.0.1:3001.
 * The API accepts the dashboard only from ADMIN_URL (http://127.0.0.1:3001), and the
 * distinct host keeps agent cookies apart from the website's on localhost:3000.
 */
function canonicalDevHost(): Plugin {
	return {
		name: "lqz-canonical-dev-host",
		apply: "serve",
		configureServer(server) {
			server.middlewares.use((req, res, next) => {
				if (req.headers.host && req.headers.host !== DEV_HOST) {
					res.statusCode = 307;
					res.setHeader("Location", `http://${DEV_HOST}${req.url ?? "/"}`);
					res.end();
					return;
				}
				next();
			});
		},
	};
}

export default defineConfig({
	resolve: {
		tsconfigPaths: true,
		// Linked workspace packages (packages/chat-*) must share these copies.
		dedupe: ["react", "react-dom", "@tanstack/react-query", "zod"],
	},
	plugins: [canonicalDevHost(), tailwindcss(), tanstackStart(), viteReact()],
	server: {
		// 127.0.0.1:3001 is a different host from the website's localhost:3000,
		// so the browser keeps separate session cookies for agent and customer.
		host: "127.0.0.1",
		port: 3001,
		strictPort: true,
		// Same-origin /api (incl. WebSocket). No changeOrigin: the API checks the
		// browser's Origin (http://127.0.0.1:3001 = ADMIN_URL), forwarded as is.
		proxy: {
			"/api": { target: "http://localhost:8080", ws: true },
		},
	},
});
