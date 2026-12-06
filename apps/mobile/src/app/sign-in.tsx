/**
 * Signed-out screen (plan §7): badge, the CMS sign-in heading and text, "Continue with
 * Google". Development builds also offer the API's developer sign-in when it is switched
 * on (`DEV_LOGIN=true`), clearly labelled; release builds never include it.
 */
import { isApiError } from "@lqz/chat-core/api/client";
import { authConfigQuery } from "@lqz/chat-core/chat/queries";
import { useHaptics } from "@lqz/mobile-kit";
import { useEntrance } from "@lqz/mobile-kit/motion";
import { color, MIN_TOUCH, radius, space, text } from "@lqz/mobile-kit/theme";
import { Button } from "@lqz/mobile-kit/ui";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
	KeyboardAvoidingView,
	ScrollView,
	StyleSheet,
	Text,
	TextInput,
	View,
} from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { devSignIn } from "../auth/api";
import { signInWithGoogle } from "../auth/google";
import { useSession } from "../auth/SessionProvider";
import { useSite } from "../content/useContent";
import { signedOutNotice } from "../lib/session";
import { BrandBadge } from "../ui/BrandBadge";

export default function SignInScreen() {
	const insets = useSafeAreaInsets();
	const { state, signIn } = useSession();
	const haptics = useHaptics();
	const { site } = useSite();
	const config = useQuery({ ...authConfigQuery, retry: 1 });
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const enter = useEntrance("nudge", true);

	const notice =
		state.status === "signedOut" ? signedOutNotice(state.reason) : null;

	const google = async () => {
		if (busy) return;
		setBusy(true);
		setError(null);
		try {
			const result = await signInWithGoogle();
			if (result.kind === "cancelled") return; // closed by the user: say nothing
			if (result.kind === "failed") {
				haptics.play("error");
				setError(result.message);
				return;
			}
			const refused = await signIn(result.session);
			if (refused) {
				haptics.play("error");
				setError(refused);
			} else {
				haptics.play("success");
			}
		} finally {
			setBusy(false);
		}
	};

	const showGoogle = config.data ? config.data.google : !config.isError;
	const showDev = __DEV__ && config.data?.devLogin === true;

	return (
		<KeyboardAvoidingView style={styles.screen} behavior="padding">
			<ScrollView
				contentContainerStyle={[
					styles.content,
					{
						paddingTop: insets.top + space[12],
						paddingBottom: insets.bottom + space[6],
					},
				]}
				keyboardShouldPersistTaps="handled"
			>
				<Animated.View style={[styles.hero, enter]}>
					<BrandBadge size={112} label={site?.name} />
					<Text
						style={[text.display, styles.center]}
						accessibilityRole="header"
					>
						{site?.chat.signIn.heading ?? "Sign in to chat"}
					</Text>
					{site?.chat.signIn.text ? (
						<Text style={[styles.lead, styles.center]}>
							{site.chat.signIn.text}
						</Text>
					) : null}
				</Animated.View>

				<View style={styles.actions}>
					{notice ? (
						<Text style={[styles.notice, styles.center]}>{notice}</Text>
					) : null}
					{config.isError ? (
						<View style={styles.problem}>
							<Text style={[styles.errorText, styles.center]}>
								{isApiError(config.error) && config.error.isUnavailable
									? "Couldn’t reach the chat service. Check your connection."
									: "Sign-in isn’t available right now."}
							</Text>
							<Button
								label="Try again"
								variant="secondary"
								busy={config.isFetching}
								onPress={() => void config.refetch()}
							/>
						</View>
					) : null}
					{showGoogle ? (
						<Button
							label="Continue with Google"
							busy={busy}
							disabled={config.isPending}
							onPress={() => void google()}
							accessibilityHint="Opens Google sign-in in a secure browser window"
						/>
					) : null}
					{error ? (
						<Text
							style={[styles.errorText, styles.center]}
							accessibilityLiveRegion="assertive"
						>
							{error}
						</Text>
					) : null}
					{showDev ? <DevSignIn disabled={busy} /> : null}
				</View>
			</ScrollView>
		</KeyboardAvoidingView>
	);
}

/** Development builds only (`__DEV__`), and only when the API has DEV_LOGIN=true. */
function DevSignIn({ disabled }: { disabled: boolean }) {
	const { signIn } = useSession();
	const [open, setOpen] = useState(false);
	const [email, setEmail] = useState("");
	const [name, setName] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const submit = async () => {
		if (busy) return;
		setBusy(true);
		setError(null);
		try {
			const session = await devSignIn(email.trim(), name.trim());
			const refused = await signIn(session);
			if (refused) setError(refused);
		} catch (e) {
			setError(isApiError(e) ? e.message : "Developer sign-in failed.");
		} finally {
			setBusy(false);
		}
	};

	if (!open) {
		return (
			<Button
				label="Developer sign-in"
				variant="quiet"
				disabled={disabled}
				onPress={() => setOpen(true)}
				accessibilityHint="Development builds only"
			/>
		);
	}
	return (
		<View style={styles.dev}>
			<Text style={text.label}>Developer sign-in · development build only</Text>
			<TextInput
				value={email}
				onChangeText={setEmail}
				placeholder="Email"
				placeholderTextColor={color.ink3}
				autoCapitalize="none"
				autoComplete="off"
				autoCorrect={false}
				keyboardType="email-address"
				accessibilityLabel="Email"
				style={styles.input}
			/>
			<TextInput
				value={name}
				onChangeText={setName}
				placeholder="Name"
				placeholderTextColor={color.ink3}
				accessibilityLabel="Name"
				style={styles.input}
			/>
			{error ? <Text style={styles.errorText}>{error}</Text> : null}
			<Button
				label="Sign in (development)"
				variant="secondary"
				busy={busy}
				disabled={!email.trim() || disabled}
				onPress={() => void submit()}
			/>
		</View>
	);
}

const styles = StyleSheet.create({
	screen: { flex: 1, backgroundColor: color.bg },
	content: {
		flexGrow: 1,
		paddingHorizontal: space[6],
		justifyContent: "space-between",
		gap: space[8],
	},
	hero: { alignItems: "center", gap: space[4] },
	center: { textAlign: "center" },
	lead: { ...text.body, color: color.ink2, maxWidth: 380 },
	actions: { gap: space[3] },
	notice: { ...text.body, color: color.ink2 },
	problem: { gap: space[3] },
	errorText: { ...text.body, color: color.error },
	dev: {
		gap: space[2],
		padding: space[4],
		borderRadius: radius.lg,
		borderWidth: 1,
		borderStyle: "dashed",
		borderColor: color.lineStrong,
	},
	input: {
		...text.body,
		minHeight: MIN_TOUCH,
		paddingHorizontal: space[3],
		borderRadius: radius.md,
		borderWidth: 1,
		borderColor: color.lineStrong,
		backgroundColor: color.surface,
	},
});
