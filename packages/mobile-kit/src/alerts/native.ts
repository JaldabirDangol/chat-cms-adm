/**
 * Message alerts on the device: the chime (expo-audio), local system notifications and
 * their permission (expo-notifications), the two remembered switches, and this phone's
 * push registration (docs/api/push-v1.md). With push, the server notifies a background or
 * closed app; without it (no Firebase in this build or on the server) local notifications
 * still work until the system suspends the app.
 * Nothing here throws: an alert that can't play must never break the chat.
 */
import type { Message } from "@lqz/chat-core/api/schemas";
import { throttleAllows } from "@lqz/chat-core/chat/sound";
import { messageSummary, previewText } from "@lqz/chat-core/chat/unread";
import type { KeyValueStorage } from "@lqz/chat-core/platform";
import {
	type AudioPlayer,
	createAudioPlayer,
	setAudioModeAsync,
} from "expo-audio";
import * as Notifications from "expo-notifications";
import { AppState, Platform } from "react-native";
import {
	type AlertPermission,
	alertPermission,
	CHANNEL_SILENT,
	CHANNEL_SOUND,
	parseSwitch,
	planAlert,
	shouldAsk,
	wantsPush,
} from "./decide";

/** Bundled into the native app by the expo-notifications plugin (`sounds` in app.json). */
const SOUND_FILE = "message_chime.wav";
const VIBRATION = [0, 180, 90, 180];
const KEYS = {
	sound: "lqz.alerts.sound.v1",
	notifications: "lqz.alerts.notifications.v1",
	asked: "lqz.alerts.asked.v1",
	/** "yes" from the first registration until the phone is unregistered again. */
	push: "lqz.alerts.push.v1",
} as const;

export type AlertState = {
	sound: boolean;
	notifications: boolean;
	permission: AlertPermission;
	/** The server reaches this phone while the app is closed. */
	push: boolean;
};

/** The API calls behind push (chat-core `api/endpoints`). */
export type PushApi = {
	/** False when the server has no push set up. */
	register: (token: string, sound: boolean) => Promise<boolean>;
	unregister: () => Promise<void>;
};

export type MessageAlerts = ReturnType<typeof createMessageAlerts>;

/** One per app, created at module level; call `start()` once at startup. */
export function createMessageAlerts(opts: {
	storage: KeyValueStorage;
	/** Notification accent on Android (icon tint). */
	color: string;
	push: PushApi;
}) {
	const { storage } = opts;
	const read = (key: string) => {
		try {
			return storage.getItem(key);
		} catch {
			return null;
		}
	};
	const write = (key: string, value: string) => {
		try {
			storage.setItem(key, value);
		} catch {
			// Still applies for this run.
		}
	};

	let state: AlertState = {
		sound: parseSwitch(read(KEYS.sound)),
		notifications: parseSwitch(read(KEYS.notifications)),
		permission: "unknown",
		push: false,
	};
	const listeners = new Set<() => void>();
	const update = (patch: Partial<AlertState>) => {
		state = { ...state, ...patch };
		for (const fn of listeners) fn();
	};

	let started = false;
	let channels: Promise<void> = Promise.resolve();
	let player: AudioPlayer | null = null;
	let lastChime: number | null = null;

	let signedIn: boolean | null = null; // null until the stored session is read
	let registered: string | null = null; // what the server has for this session
	let lastToken: string | null = null;
	let pushQueue: Promise<void> = Promise.resolve();
	let badge: number | null = null; // what the app icon shows, as far as we know

	/** The number on the app icon (launchers that support one); 0 takes it away. */
	function setBadge(count: number) {
		const n = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
		if (n === badge) return;
		badge = n;
		void Notifications.setBadgeCountAsync(n).catch(() => {
			badge = null; // try again next time
		});
	}

	/** Bring the server's registration in line with the switches. One at a time, in order. */
	function syncPush() {
		if (Platform.OS !== "android") return;
		pushQueue = pushQueue.then(runPushSync).catch(() => {
			// Offline, or a build without Firebase: tried again when the app is next opened.
		});
	}

	async function runPushSync() {
		if (signedIn === null) return;
		const want = wantsPush({ ...state, signedIn });
		if (want === null) return;
		if (!want) {
			registered = null;
			if (state.push) update({ push: false });
			if (read(KEYS.push) !== "yes") return;
			// Signed out: the session can't be used any more (and signing out may not have
			// reached the server), so make the phone's token invalid instead.
			if (signedIn) await opts.push.unregister();
			else await Notifications.unregisterForNotificationsAsync();
			write(KEYS.push, "no");
			return;
		}
		const { data } = await Notifications.getDevicePushTokenAsync();
		const token = String(data);
		lastToken = token;
		const key = `${state.sound} ${token}`;
		if (registered === key) return;
		write(KEYS.push, "yes");
		const enabled = await opts.push.register(token, state.sound);
		registered = enabled ? key : null;
		if (state.push !== enabled) update({ push: enabled });
	}

	async function createChannels() {
		if (Platform.OS !== "android") return;
		const shared = {
			importance: Notifications.AndroidImportance.HIGH,
			vibrationPattern: VIBRATION,
			enableVibrate: true,
			// Locked phones follow their own "hide sensitive content" setting.
			lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
		};
		await Notifications.setNotificationChannelAsync(CHANNEL_SOUND, {
			...shared,
			name: "Messages",
			sound: SOUND_FILE,
		});
		await Notifications.setNotificationChannelAsync(CHANNEL_SILENT, {
			...shared,
			name: "Messages (no sound)",
			sound: null,
		});
	}

	async function refreshPermission() {
		try {
			update({
				permission: alertPermission(await Notifications.getPermissionsAsync()),
			});
		} catch {
			// Keep the last known state.
		}
		syncPush();
	}

	/** Show the system's permission question. */
	async function requestPermission() {
		write(KEYS.asked, "yes");
		try {
			// Android 13+ only asks once a channel exists.
			await channels;
			update({
				permission: alertPermission(
					await Notifications.requestPermissionsAsync(),
				),
			});
			syncPush();
		} catch {
			await refreshPermission();
		}
	}

	function chime() {
		const now = Date.now();
		if (!throttleAllows(lastChime, now)) return;
		lastChime = now;
		try {
			player ??= createAudioPlayer(
				require("../../assets/message_chime.wav") as number,
			);
			const p = player;
			void p
				.seekTo(0)
				.then(() => p.play())
				.catch(() => {});
		} catch {
			// No audio output.
		}
	}

	return {
		getState: () => state,
		subscribe(fn: () => void) {
			listeners.add(fn);
			return () => {
				listeners.delete(fn);
			};
		},

		start() {
			if (started) return;
			started = true;
			// `planAlert` already decided to show it: let the system present it in the
			// foreground too. Sound or silence comes from the channel and the content.
			Notifications.setNotificationHandler({
				// A push that arrives while the app is in front is dropped: the socket
				// delivers the same message.
				handleNotification: async ({ request }) => {
					const trigger = request.trigger;
					const show = !(
						trigger &&
						"type" in trigger &&
						trigger.type === "push"
					);
					return {
						shouldShowBanner: show,
						shouldShowList: show,
						shouldPlaySound: show,
						shouldSetBadge: false,
					};
				},
			});
			channels = createChannels().catch(() => {});
			// Respect the silent switch; never pause the person's music.
			void setAudioModeAsync({
				playsInSilentMode: false,
				interruptionMode: "mixWithOthers",
			}).catch(() => {});
			void refreshPermission();
			// Firebase replaces tokens now and then. (Asking for the token also calls this.)
			Notifications.addPushTokenListener(({ data }) => {
				if (String(data) !== lastToken) syncPush();
			});
			// They may come back from the phone's settings.
			AppState.addEventListener("change", (s) => {
				if (s === "active") void refreshPermission();
			});
		},

		setSound(on: boolean) {
			write(KEYS.sound, on ? "on" : "off");
			update({ sound: on });
			syncPush();
		},
		setNotifications(on: boolean) {
			write(KEYS.notifications, on ? "on" : "off");
			update({ notifications: on });
			syncPush();
		},
		requestPermission,
		/** Call when the session is restored, starts or ends. */
		setSignedIn(on: boolean) {
			signedIn = on;
			registered = null;
			syncPush();
		},
		/** Ask for permission, once ever, at a moment when alerts are clearly useful. */
		async askOnce() {
			const askedBefore = read(KEYS.asked) !== null;
			if (shouldAsk({ ...state, askedBefore })) await requestPermission();
		},

		/** Alert for a message from the other side. `buzz` is the in-app haptic. */
		async message(
			message: Message,
			ctx: {
				title: string;
				conversationOpen: boolean;
				buzz: () => void;
			},
		) {
			const plan = planAlert({
				fromOther: true,
				active: AppState.currentState === "active",
				conversationOpen: ctx.conversationOpen,
				sound: state.sound,
				notifications: state.notifications && state.permission === "granted",
				push: state.push,
			});
			if (plan.kind === "none") return;
			if (plan.kind === "inApp") {
				if (plan.chime) chime();
				ctx.buzz();
				return;
			}
			try {
				await channels;
				await Notifications.scheduleNotificationAsync({
					// One notification per conversation: a newer message replaces it.
					identifier: message.conversationId,
					content: {
						title: ctx.title,
						body: previewText(messageSummary(message)),
						data: { conversationId: message.conversationId },
						sound: plan.sound ? SOUND_FILE : false,
						vibrate: VIBRATION,
						color: opts.color,
					},
					trigger:
						Platform.OS === "android" ? { channelId: plan.channelId } : null,
				});
			} catch {
				// The message is in the chat either way.
			}
		},

		/** The conversation is being read: take its notification away. */
		clear(conversationId: string) {
			void Notifications.dismissNotificationAsync(conversationId).catch(
				() => {},
			);
		},
		/**
		 * The app icon count, kept in step with what is unread while the app runs (a push
		 * sets it while the app is closed: docs/api/push-v1.md).
		 */
		setBadge,
		/** Signed out: leave no message previews or count behind. */
		clearAll() {
			void Notifications.dismissAllNotificationsAsync().catch(() => {});
			badge = null;
			setBadge(0);
		},
	};
}
