# syntax=docker/dockerfile:1
# Agent inbox (TanStack Start SSR) on Bun. Same layout as apps/web/Dockerfile.
# Build from the repo root:  docker build -f apps/admin/Dockerfile -t lqz-admin .
# Dokploy: build path apps/admin, Dockerfile "Dockerfile", Docker context "." (= repo root).
# Installs only this app's workspace and the shared packages it imports
# (packages/chat-core, packages/chat-ui); other workspaces contribute only their
# package.json so the frozen lockfile still matches.
# Bun >= 1.4 at runtime: 1.3.9 crashes importing react-dom/server with NODE_ENV=production
# ("Expected CommonJS module to have a function wrapper"). The lockfile works with both.
ARG BUN_VERSION=1.4.5

FROM oven/bun:${BUN_VERSION} AS manifests
WORKDIR /app
COPY package.json bun.lock ./
COPY apps/web/package.json apps/web/
COPY apps/admin/package.json apps/admin/
COPY apps/mobile/package.json apps/mobile/
COPY apps/mobile-admin/package.json apps/mobile-admin/
COPY packages/chat-core/package.json packages/chat-core/
COPY packages/chat-ui/package.json packages/chat-ui/
COPY packages/design-tokens/package.json packages/design-tokens/
COPY packages/mobile-kit/package.json packages/mobile-kit/

FROM manifests AS build
RUN bun install --frozen-lockfile --filter admin
COPY packages/chat-core packages/chat-core
COPY packages/chat-ui packages/chat-ui
COPY apps/admin apps/admin
WORKDIR /app/apps/admin
ENV NODE_ENV=production
RUN bun run build
# Vite leaves react, router, zod, ... as imports in dist/server. Bundle them in, so the
# runtime image needs no node_modules (the app's "dependencies" also list build-only
# tooling such as tailwind and vite plugins, ~180 MB).
RUN bun build ./dist/server/server.js --target=bun --splitting --production \
	--outdir=/out/dist/server \
	&& cp -r dist/client /out/dist/client

FROM oven/bun:${BUN_VERSION}-slim
WORKDIR /app
COPY --from=build /out/dist apps/admin/dist
# Minimal production server: static files from dist/client, everything else to the
# TanStack Start handler (SSR + server functions). /healthz is for Docker/Dokploy.
COPY <<'EOF' apps/admin/serve.ts
import { resolve, sep } from "node:path";
import start from "./dist/server/server.js";

const clientDir = resolve(import.meta.dir, "dist/client");
const port = Number(process.env.PORT ?? 3001);

async function staticFile(pathname: string): Promise<Response | null> {
	let decoded: string;
	try {
		decoded = decodeURIComponent(pathname);
	} catch {
		return null;
	}
	const path = resolve(clientDir, `.${decoded}`);
	if (!path.startsWith(clientDir + sep)) return null;
	const file = Bun.file(path);
	if (!(await file.exists())) return null;
	const immutable = decoded.startsWith("/assets/");
	return new Response(file, {
		headers: {
			"Cache-Control": immutable
				? "public, max-age=31536000, immutable"
				: "public, max-age=3600",
		},
	});
}

const server = Bun.serve({
	port,
	hostname: "0.0.0.0",
	async fetch(request) {
		const { pathname } = new URL(request.url);
		if (pathname === "/healthz") return new Response("ok");
		if (request.method === "GET" || request.method === "HEAD") {
			const file = await staticFile(pathname);
			if (file) return file;
		}
		return start.fetch(request);
	},
});
console.log(`listening on :${server.port}`);
EOF
ENV NODE_ENV=production PORT=3001
EXPOSE 3001
USER bun
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
	CMD ["bun", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||3001)+'/healthz').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
WORKDIR /app/apps/admin
CMD ["bun", "serve.ts"]
