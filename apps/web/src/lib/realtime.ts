import { useEffect, useRef, useState } from "react";
import { type Message, socketEventSchema } from "#/lib/api/schemas";
import { backoffDelay, socketUrl } from "#/lib/chat/urls";

export type ConnectionState = "connecting" | "online" | "offline";

export const PING_INTERVAL_MS = 25_000;
/** No pong (or any frame) this long after a ping → treat the socket as dead. */
export const PONG_TIMEOUT_MS = 10_000;

type Handlers = {
	/** Every successful (re)connect. Do the `after=` catch-up here. */
	onOpen?: () => void;
	onClose?: () => void;
	onMessage?: (message: Message) => void;
};

/**
 * Native WebSocket to `/api/ws` with keepalive pings, exponential backoff with
 * jitter (0.5 s → 15 s), and immediate reconnects when the browser comes back
 * online or the tab becomes visible. Returns honest connection state.
 */
export function useRealtime(enabled: boolean, handlers: Handlers) {
	const [state, setState] = useState<ConnectionState>("connecting");
	const [hasConnected, setHasConnected] = useState(false);
	const ref = useRef(handlers);
	ref.current = handlers;

	useEffect(() => {
		if (!enabled) return;
		let ws: WebSocket | null = null;
		let attempt = 0;
		let disposed = false;
		let retryTimer: ReturnType<typeof setTimeout> | undefined;
		let pingTimer: ReturnType<typeof setInterval> | undefined;
		let pongTimer: ReturnType<typeof setTimeout> | undefined;

		const stopTimers = () => {
			clearInterval(pingTimer);
			clearTimeout(pongTimer);
		};

		const handleClosed = () => {
			stopTimers();
			ws = null;
			if (disposed) return;
			setState(!navigator.onLine || attempt >= 2 ? "offline" : "connecting");
			ref.current.onClose?.();
			clearTimeout(retryTimer);
			retryTimer = setTimeout(connect, backoffDelay(attempt++));
		};

		/** Detach and close a socket we no longer trust, then go through the close path. */
		const drop = () => {
			if (!ws) return;
			const s = ws;
			s.onopen = s.onmessage = s.onclose = s.onerror = null;
			try {
				s.close();
			} catch {}
			handleClosed();
		};

		function connect() {
			clearTimeout(retryTimer);
			if (disposed || ws) return;
			if (!navigator.onLine) {
				setState("offline");
				return; // the `online` event reconnects
			}
			setState((s) => (s === "offline" ? s : "connecting"));
			let socket: WebSocket;
			try {
				socket = new WebSocket(socketUrl(window.location));
			} catch {
				handleClosed();
				return;
			}
			ws = socket;
			socket.onopen = () => {
				attempt = 0;
				setState("online");
				setHasConnected(true);
				pingTimer = setInterval(() => {
					if (socket.readyState !== WebSocket.OPEN) return;
					socket.send(JSON.stringify({ type: "ping" }));
					clearTimeout(pongTimer);
					pongTimer = setTimeout(drop, PONG_TIMEOUT_MS);
				}, PING_INTERVAL_MS);
				ref.current.onOpen?.();
			};
			socket.onmessage = (e) => {
				clearTimeout(pongTimer); // any frame proves the link is alive
				let json: unknown;
				try {
					json = JSON.parse(String(e.data));
				} catch {
					return;
				}
				const parsed = socketEventSchema.safeParse(json);
				if (parsed.success && parsed.data.type === "message.created") {
					ref.current.onMessage?.(parsed.data.message);
				}
			};
			socket.onclose = handleClosed;
			socket.onerror = () => {}; // `close` always follows
		}

		const reconnectNow = () => {
			if (disposed) return;
			if (ws && ws.readyState === WebSocket.OPEN) return;
			attempt = 0;
			if (ws) drop();
			else connect();
		};
		const onOnline = () => reconnectNow();
		const onOffline = () => {
			setState("offline");
			drop();
		};
		const onVisible = () => {
			if (document.visibilityState === "visible") reconnectNow();
		};

		window.addEventListener("online", onOnline);
		window.addEventListener("offline", onOffline);
		document.addEventListener("visibilitychange", onVisible);
		connect();

		return () => {
			disposed = true;
			clearTimeout(retryTimer);
			stopTimers();
			window.removeEventListener("online", onOnline);
			window.removeEventListener("offline", onOffline);
			document.removeEventListener("visibilitychange", onVisible);
			if (ws) {
				ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null;
				ws.close();
				ws = null;
			}
		};
	}, [enabled]);

	return { state, hasConnected };
}
