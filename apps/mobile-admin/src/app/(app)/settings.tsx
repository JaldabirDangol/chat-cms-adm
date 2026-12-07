/**
 * Settings (plan §7b). Chat history retention is view-only on the phone: shortening it
 * deletes messages, so it stays in the web inbox with its typed confirmation.
 */
import { getSettings } from "@lqz/chat-core/api/endpoints";
import { AlertSettings } from "@lqz/mobile-kit/alerts";
import { color, space, text } from "@lqz/mobile-kit/theme";
import { Button } from "@lqz/mobile-kit/ui";
import { useQuery } from "@tanstack/react-query";
import * as LocalAuthentication from "expo-local-authentication";
import type { ReactNode } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { alerts } from "../../alerts";
import { useInbox } from "../../inbox/InboxProvider";
import { inboxKeys } from "../../inbox/inboxQueries";
import { errorText } from "../../lib/errors";
import { deviceSecurity } from "../../lib/lock";
import { retentionLabel } from "../../lib/retention";
import { BackButton } from "../../ui/BackButton";
import { ScreenHeader } from "../../ui/ScreenHeader";

export default function SettingsScreen() {
	const { user } = useInbox();
	const settings = useQuery({
		queryKey: inboxKeys.settings(user.id),
		queryFn: ({ signal }) => getSettings(signal),
	});
	const security = useQuery({
		queryKey: ["device", "security"],
		queryFn: async () =>
			deviceSecurity(await LocalAuthentication.getEnrolledLevelAsync()),
		staleTime: 0,
	});
	const months = settings.data?.chatRetentionMonths;

	return (
		<View style={styles.screen}>
			<ScreenHeader title="Settings" leading={<BackButton />} />
			<ScrollView contentContainerStyle={styles.content}>
				<Section title="New messages">
					<AlertSettings
						alerts={alerts}
						soundHint="Play a chime when a customer writes"
						what="customer messages"
					/>
				</Section>
				<Section title="Chat history">
					{settings.data ? (
						<>
							<Text style={text.body}>
								{months
									? `Messages older than ${retentionLabel(months)} are deleted.`
									: "Messages are kept forever."}
							</Text>
							<Text style={styles.muted}>
								Change this in the web inbox, under Settings.
							</Text>
						</>
					) : settings.isError ? (
						<>
							<Text style={styles.muted}>{errorText(settings.error)}</Text>
							<Button
								label="Try again"
								variant="secondary"
								busy={settings.isFetching}
								onPress={() => void settings.refetch()}
							/>
						</>
					) : (
						<Text style={styles.muted}>Loading…</Text>
					)}
				</Section>
				<Section title="App lock">
					<Text style={text.body}>
						{security.data === "none"
							? "Off: this phone has no screen lock. Set up a PIN, pattern, password or fingerprint in your phone’s settings to protect customer messages."
							: "The app locks after 5 minutes in the background and when it is opened again after closing. Unlock it with your phone’s fingerprint, face or passcode."}
					</Text>
				</Section>
			</ScrollView>
		</View>
	);
}

function Section({ title, children }: { title: string; children: ReactNode }) {
	return (
		<View style={styles.section}>
			<Text style={[text.title, styles.title]} accessibilityRole="header">
				{title}
			</Text>
			{children}
		</View>
	);
}

const styles = StyleSheet.create({
	screen: { flex: 1, backgroundColor: color.bg },
	content: { padding: space[4], gap: space[6], paddingBottom: space[10] },
	section: { gap: space[2] },
	title: { fontSize: 18, lineHeight: 24 },
	muted: { ...text.body, color: color.ink2 },
});
