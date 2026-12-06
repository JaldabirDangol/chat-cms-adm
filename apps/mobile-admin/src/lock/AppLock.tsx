/**
 * App lock (docs/phases/09-mobile-plan.md §5.7, §8.3b), driven by the pure state machine
 * in src/lib/lock.ts. The signed-in screens stay mounted underneath (socket, outbox and
 * drafts keep working); only a cover hides them:
 * - the moment the app leaves the foreground (so the app switcher shows no messages);
 * - after 5 minutes in the background, or on a cold start with a stored session, until
 *   the phone's biometrics or passcode unlock it (expo-local-authentication).
 * A phone without any screen lock can't be locked this way: the app explains that and
 * lets the agent continue or sign out, instead of locking them out for good.
 */
import { useHaptics } from "@lqz/mobile-kit";
import { color, space, text } from "@lqz/mobile-kit/theme";
import { Button } from "@lqz/mobile-kit/ui";
import * as LocalAuthentication from "expo-local-authentication";
import {
	type ReactNode,
	useCallback,
	useEffect,
	useReducer,
	useRef,
	useState,
} from "react";
import { AppState, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useSession } from "../auth/SessionProvider";
import {
	type DeviceSecurity,
	deviceSecurity,
	initialLock,
	lockReducer,
	unlockMessage,
} from "../lib/lock";
import { BrandBadge } from "../ui/BrandBadge";

export function AppLock({
	startLocked,
	children,
}: {
	/** Lock at once (a session restored on a cold start). */
	startLocked: boolean;
	children: ReactNode;
}) {
	const [state, dispatch] = useReducer(
		lockReducer,
		startLocked,
		(locked): typeof initialLock =>
			lockReducer(initialLock, { type: "start", locked }),
	);

	useEffect(() => {
		const sub = AppState.addEventListener("change", (s) =>
			dispatch({ type: "appState", state: s, at: Date.now() }),
		);
		return () => sub.remove();
	}, []);

	return (
		<View style={styles.fill}>
			{children}
			{state.covered ? (
				<Animated.View
					style={[StyleSheet.absoluteFill, styles.cover]}
					exiting={FadeOut.duration(160)}
					accessibilityViewIsModal
					importantForAccessibility="yes"
				>
					{state.locked ? (
						<LockScreen onUnlocked={() => dispatch({ type: "unlocked" })} />
					) : (
						<View style={styles.center}>
							<BrandBadge size={96} />
						</View>
					)}
				</Animated.View>
			) : null}
		</View>
	);
}

function LockScreen({ onUnlocked }: { onUnlocked: () => void }) {
	const insets = useSafeAreaInsets();
	const haptics = useHaptics();
	const { signOut } = useSession();
	const [security, setSecurity] = useState<DeviceSecurity | null>(null);
	const [busy, setBusy] = useState(false);
	const [message, setMessage] = useState<string | null>(null);
	const prompted = useRef(false);

	const unlock = useCallback(async () => {
		setBusy(true);
		setMessage(null);
		try {
			const result = await LocalAuthentication.authenticateAsync({
				promptMessage: "Unlock LQZ Team",
				cancelLabel: "Cancel",
				disableDeviceFallback: false,
			});
			if (result.success) {
				haptics.play("success");
				onUnlocked();
				return;
			}
			setMessage(unlockMessage(result));
		} catch {
			setMessage("Couldn’t unlock. Please try again.");
		} finally {
			setBusy(false);
		}
	}, [haptics, onUnlocked]);

	useEffect(() => {
		let cancelled = false;
		void LocalAuthentication.getEnrolledLevelAsync()
			.then((level) => {
				if (!cancelled) setSecurity(deviceSecurity(level));
			})
			.catch(() => {
				if (!cancelled) setSecurity("none");
			});
		return () => {
			cancelled = true;
		};
	}, []);

	// Ask once on its own as soon as the lock shows (and the app is in front).
	useEffect(() => {
		if (security === null || security === "none" || prompted.current) return;
		if (AppState.currentState !== "active") return;
		prompted.current = true;
		void unlock();
	}, [security, unlock]);

	return (
		<Animated.View
			entering={FadeIn.duration(160)}
			style={[
				styles.lock,
				{
					paddingTop: insets.top + space[12],
					paddingBottom: insets.bottom + space[6],
				},
			]}
		>
			<View style={styles.hero}>
				<BrandBadge size={96} />
				<Text style={[text.display, styles.centerText]} accessibilityRole="header">
					LQZ Team is locked
				</Text>
				<Text style={[styles.lead, styles.centerText]}>
					{security === "none"
						? "This phone has no screen lock, so the app can’t protect customer messages with it. Set up a PIN, pattern, password or fingerprint in your phone’s settings."
						: "Unlock with your fingerprint, face or phone passcode to see the inbox."}
				</Text>
				{message ? (
					<Text
						style={[styles.error, styles.centerText]}
						accessibilityLiveRegion="polite"
					>
						{message}
					</Text>
				) : null}
			</View>
			<View style={styles.actions}>
				{security === "none" ? (
					<Button label="Continue without a lock" onPress={onUnlocked} />
				) : (
					<Button
						label="Unlock"
						busy={busy}
						disabled={security === null}
						onPress={() => void unlock()}
					/>
				)}
				<Button
					label="Sign out"
					variant="quiet"
					onPress={() => void signOut()}
				/>
			</View>
		</Animated.View>
	);
}

const styles = StyleSheet.create({
	fill: { flex: 1 },
	cover: { backgroundColor: color.bg, zIndex: 100, elevation: 100 },
	center: { flex: 1, alignItems: "center", justifyContent: "center" },
	lock: {
		flex: 1,
		paddingHorizontal: space[6],
		justifyContent: "space-between",
	},
	hero: { alignItems: "center", gap: space[4] },
	centerText: { textAlign: "center" },
	lead: { ...text.body, color: color.ink2, maxWidth: 360 },
	error: { ...text.body, color: color.error },
	actions: { gap: space[3] },
});
