/**
 * Signed-out screen of the team app (plan §7b): the team's email + password (the API's
 * agent login, `client: "mobile"`). Development builds also offer the API's developer
 * sign-in with an agent email when it is switched on (`DEV_LOGIN=true`), clearly
 * labelled; release builds never include it. Customer accounts are refused.
 */
import { isApiError } from "@lqz/chat-core/api/client";
import { passwordLoginInputSchema } from "@lqz/chat-core/api/schemas";
import { authConfigQuery } from "@lqz/chat-core/chat/queries";
import { useHaptics } from "@lqz/mobile-kit";
import { color, MIN_TOUCH, radius, space, text } from "@lqz/mobile-kit/theme";
import { Button } from "@lqz/mobile-kit/ui";
import { useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
import {
	KeyboardAvoidingView,
	Platform,
	ScrollView,
	StyleSheet,
	Text,
	TextInput,
	View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { devSignIn, passwordSignIn } from "../auth/api";
import { useSession } from "../auth/SessionProvider";
import { signedOutNotice, signInError } from "../lib/session";
import { BrandBadge } from "../ui/BrandBadge";

export default function SignInScreen() {
	const insets = useSafeAreaInsets();
	const { state, signIn } = useSession();
	const haptics = useHaptics();
	const config = useQuery({ ...authConfigQuery, retry: 1 });
	const [email, setEmail] = useState("");
	const [password, setPassword] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const passwordRef = useRef<React.ComponentRef<typeof TextInput>>(null);

	const notice =
		state.status === "signedOut" ? signedOutNotice(state.reason) : null;

	const submit = async () => {
		if (busy) return;
		const parsed = passwordLoginInputSchema.safeParse({ email, password });
		if (!parsed.success) {
			setError(parsed.error.issues[0]?.message ?? "Check the form.");
			return;
		}
		setBusy(true);
		setError(null);
		try {
			const session = await passwordSignIn(
				parsed.data.email,
				parsed.data.password,
			);
			const refused = await signIn(session);
			if (refused) {
				haptics.play("error");
				setError(refused);
			} else {
				haptics.play("success");
			}
		} catch (e) {
			haptics.play("error");
			setError(
				isApiError(e)
					? signInError(e.isUnavailable ? 0 : e.status, e.message)
					: signInError(null),
			);
		} finally {
			setBusy(false);
		}
	};

	const passwordAvailable = config.data ? config.data.passwordLogin : true;
	const showDev = __DEV__ && config.data?.devLogin === true;

	return (
		<KeyboardAvoidingView
			style={styles.screen}
			behavior={Platform.OS === "ios" ? "padding" : undefined}
		>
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
				<View style={styles.hero}>
					<BrandBadge size={88} />
					<Text style={[text.label, styles.center]}>Team</Text>
					<Text
						style={[text.display, styles.center]}
						accessibilityRole="header"
					>
						Sign in to the inbox
					</Text>
				</View>

				<View style={styles.form}>
					{notice ? (
						<Text style={[styles.notice, styles.center]}>{notice}</Text>
					) : null}
					{config.isError ? (
						<View style={styles.problem}>
							<Text style={[styles.errorText, styles.center]}>
								Couldn’t reach the server. Check your connection.
							</Text>
							<Button
								label="Try again"
								variant="secondary"
								busy={config.isFetching}
								onPress={() => void config.refetch()}
							/>
						</View>
					) : null}
					{passwordAvailable ? (
						<>
							<TextInput
								value={email}
								onChangeText={setEmail}
								placeholder="Email"
								placeholderTextColor={color.ink3}
								autoCapitalize="none"
								autoComplete="email"
								autoCorrect={false}
								keyboardType="email-address"
								textContentType="username"
								returnKeyType="next"
								onSubmitEditing={() => passwordRef.current?.focus()}
								accessibilityLabel="Email"
								style={styles.input}
							/>
							<TextInput
								ref={passwordRef}
								value={password}
								onChangeText={setPassword}
								placeholder="Password"
								placeholderTextColor={color.ink3}
								secureTextEntry
								autoComplete="current-password"
								textContentType="password"
								returnKeyType="go"
								onSubmitEditing={() => void submit()}
								accessibilityLabel="Password"
								style={styles.input}
							/>
							<Button
								label="Sign in"
								busy={busy}
								disabled={config.isPending}
								onPress={() => void submit()}
							/>
						</>
					) : (
						<Text style={[styles.notice, styles.center]}>
							Password sign-in isn’t switched on for this server.
						</Text>
					)}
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
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const submit = async () => {
		if (busy) return;
		setBusy(true);
		setError(null);
		try {
			const trimmed = email.trim();
			const session = await devSignIn(
				trimmed,
				trimmed.split("@")[0] || "Agent",
			);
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
			<Text style={text.caption}>
				Use an email the API lists as an agent (AGENT_EMAILS).
			</Text>
			<TextInput
				value={email}
				onChangeText={setEmail}
				placeholder="Agent email"
				placeholderTextColor={color.ink3}
				autoCapitalize="none"
				autoComplete="off"
				autoCorrect={false}
				keyboardType="email-address"
				accessibilityLabel="Agent email"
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
	hero: { alignItems: "center", gap: space[3] },
	center: { textAlign: "center" },
	form: { gap: space[3] },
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
		minHeight: MIN_TOUCH + 4,
		paddingHorizontal: space[3],
		borderRadius: radius.md,
		borderWidth: 1,
		borderColor: color.lineStrong,
		backgroundColor: color.surface,
	},
});
