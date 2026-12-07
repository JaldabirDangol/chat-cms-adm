/** More (plan §7b): quiet players, live wins, settings, signed-in devices, and signing out. */
import { Avatar } from "@lqz/mobile-kit/chat";
import { color, MIN_TOUCH, space, text } from "@lqz/mobile-kit/theme";
import { Button, ConfirmDialog } from "@lqz/mobile-kit/ui";
import { type Href, useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSession, useUser } from "../../../auth/SessionProvider";
import { APP_VERSION } from "../../../config";
import { useInbox } from "../../../inbox/InboxProvider";
import { ScreenHeader } from "../../../ui/ScreenHeader";

const LINKS: { href: Href; label: string; hint: string }[] = [
	{
		href: "/quiet",
		label: "Quiet players",
		hint: "Players who haven’t written for a while",
	},
	{
		href: "/live-wins",
		label: "Live wins",
		hint: "Add wins, switch them on or off",
	},
	{
		href: "/settings",
		label: "Settings",
		hint: "Notifications, chat history and app lock",
	},
	{
		href: "/devices",
		label: "Signed-in devices",
		hint: "Sign out a lost phone or browser",
	},
];

export default function MoreScreen() {
	const user = useUser();
	const { signOut } = useSession();
	const { outbox } = useInbox();
	const router = useRouter();
	const [confirm, setConfirm] = useState(false);
	const [busy, setBusy] = useState(false);
	const unsent = outbox.outbox.length;

	return (
		<View style={styles.screen}>
			<ScreenHeader title="More" />
			<ScrollView contentContainerStyle={styles.content}>
				<View style={styles.who}>
					<Avatar name={user.name} uri={user.avatarUrl} size={52} />
					<View style={styles.grow}>
						<Text style={text.title} numberOfLines={1}>
							{user.name}
						</Text>
						<Text style={styles.muted} numberOfLines={1}>
							{user.email}
						</Text>
					</View>
				</View>
				<View>
					{LINKS.map((l) => (
						<Pressable
							key={l.label}
							onPress={() => router.push(l.href)}
							style={({ pressed }) => [styles.link, pressed && styles.pressed]}
							accessibilityRole="button"
							accessibilityLabel={l.label}
							accessibilityHint={l.hint}
						>
							<View style={styles.grow}>
								<Text style={text.bodyStrong}>{l.label}</Text>
								<Text style={styles.hint}>{l.hint}</Text>
							</View>
							<Text style={styles.chevron}>›</Text>
						</Pressable>
					))}
				</View>
				<View style={styles.out}>
					<Button
						label="Sign out"
						variant="secondary"
						onPress={() => setConfirm(true)}
					/>
					<Text style={[text.caption, styles.version]}>
						Version {APP_VERSION}
					</Text>
				</View>
			</ScrollView>
			<ConfirmDialog
				open={confirm}
				title="Sign out of this phone?"
				confirmLabel="Sign out"
				danger={unsent > 0}
				busy={busy}
				onConfirm={() => {
					setBusy(true);
					void signOut();
				}}
				onCancel={() => setConfirm(false)}
			>
				{unsent > 0
					? `${unsent} ${unsent === 1 ? "reply hasn’t" : "replies haven’t"} been sent yet and will be deleted. You’ll need the team password to sign in again.`
					: "You’ll need the team password to sign in again."}
			</ConfirmDialog>
		</View>
	);
}

const styles = StyleSheet.create({
	screen: { flex: 1, backgroundColor: color.bg },
	content: { gap: space[5], paddingBottom: space[10] },
	who: {
		flexDirection: "row",
		alignItems: "center",
		gap: space[3],
		paddingHorizontal: space[4],
		paddingTop: space[4],
	},
	grow: { flex: 1, minWidth: 0 },
	muted: { ...text.body, fontSize: 14, color: color.ink2 },
	link: {
		minHeight: MIN_TOUCH + 20,
		flexDirection: "row",
		alignItems: "center",
		gap: space[3],
		paddingHorizontal: space[4],
		paddingVertical: space[3],
		borderTopWidth: StyleSheet.hairlineWidth,
		borderTopColor: color.line,
	},
	pressed: { backgroundColor: color.bg2 },
	hint: { ...text.body, fontSize: 13, lineHeight: 18, color: color.ink2 },
	chevron: { color: color.ink2, fontSize: 24, lineHeight: 26 },
	out: { gap: space[3], paddingHorizontal: space[4] },
	version: { textAlign: "center" },
});
