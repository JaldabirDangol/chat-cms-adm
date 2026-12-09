/**
 * Account (plan §7): profile picture (change / remove), the note for the team, sound and
 * notification switches, sign out and delete account.
 */
import { isApiError } from "@lqz/chat-core/api/client";
import { AlertSettings } from "@lqz/mobile-kit/alerts";
import { Avatar } from "@lqz/mobile-kit/chat";
import { color, radius, space, text } from "@lqz/mobile-kit/theme";
import { Button, ConfirmDialog } from "@lqz/mobile-kit/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import {
	KeyboardAvoidingView,
	ScrollView,
	StyleSheet,
	Text,
	View,
} from "react-native";
import { NoteCard } from "../../account/NoteCard";
import { PayoutTagsCard } from "../../account/PayoutTagsCard";
import { useProfilePhoto } from "../../account/useProfilePhoto";
import { alerts } from "../../alerts";
import { useSession, useUser } from "../../auth/SessionProvider";
import { APP_VERSION } from "../../config";
import { ScreenHeader } from "../../ui/ScreenHeader";

export default function AccountScreen() {
	const user = useUser();
	const session = useSession();
	const router = useRouter();
	const photo = useProfilePhoto(session.updateUser);
	const [signingOut, setSigningOut] = useState(false);
	const [confirmDelete, setConfirmDelete] = useState(false);
	const [deleting, setDeleting] = useState(false);
	const [deleteError, setDeleteError] = useState<string | null>(null);

	const signOut = async () => {
		setSigningOut(true);
		await session.signOut();
	};

	const remove = async () => {
		setDeleting(true);
		setDeleteError(null);
		try {
			await session.deleteAccount();
		} catch (e) {
			setDeleting(false);
			setDeleteError(
				isApiError(e) && e.status === 401
					? "You were signed out. Sign in again to delete your account."
					: "Your account could not be deleted. Please try again.",
			);
		}
	};

	return (
		<KeyboardAvoidingView style={styles.screen} behavior="padding">
			<ScreenHeader title="Account" />
			<ScrollView
				contentContainerStyle={styles.content}
				keyboardShouldPersistTaps="handled"
			>
				<View style={styles.profile}>
					<Avatar name={user.name} uri={user.avatarUrl} size={88} />
					<View style={styles.who}>
						<Text style={text.title} numberOfLines={2}>
							{user.name}
						</Text>
						<Text style={styles.muted} numberOfLines={1}>
							{user.email}
						</Text>
					</View>
				</View>
				<View style={styles.buttons}>
					<Button
						label="Change picture"
						variant="secondary"
						busy={photo.busy}
						onPress={() => void photo.choose()}
					/>
					{user.customAvatar ? (
						<Button
							label="Use Google picture"
							variant="quiet"
							disabled={photo.busy}
							onPress={photo.remove}
						/>
					) : null}
				</View>
				{photo.problem ? (
					<Text style={styles.error} accessibilityLiveRegion="polite">
						{photo.problem}
					</Text>
				) : null}

				<PayoutTagsCard userId={user.id} />
				<NoteCard userId={user.id} />

				<Section title="New messages">
					<AlertSettings
						alerts={alerts}
						soundHint="Play a chime when the team replies"
						what="replies"
					/>
				</Section>

				<Section title="Session">
					<Button
						label="Sign out"
						variant="secondary"
						busy={signingOut}
						onPress={() => void signOut()}
					/>
					<Button
						label="Delete account"
						variant="quiet"
						onPress={() => {
							setDeleteError(null);
							setConfirmDelete(true);
						}}
						accessibilityHint="Asks for confirmation first"
					/>
				</Section>

				<Text style={[text.caption, styles.version]}>
					Version {APP_VERSION}
				</Text>
				{__DEV__ ? (
					<Button
						label="Development preview (sample data)"
						variant="quiet"
						onPress={() => router.push("/dev-preview")}
					/>
				) : null}
			</ScrollView>
			<ConfirmDialog
				open={confirmDelete}
				title="Delete your account?"
				confirmLabel="Delete account"
				busy={deleting}
				error={deleteError}
				onConfirm={() => void remove()}
				onCancel={() => setConfirmDelete(false)}
			>
				This permanently deletes your chat history (including files you and the
				team sent), your profile picture and your note, and signs you out on
				every device. It can’t be undone. Signing in again later starts a new,
				empty account.
			</ConfirmDialog>
		</KeyboardAvoidingView>
	);
}

function Section({
	title,
	children,
}: {
	title: string;
	children: React.ReactNode;
}) {
	return (
		<View style={styles.section}>
			<Text style={text.label} accessibilityRole="header">
				{title}
			</Text>
			{children}
		</View>
	);
}

const styles = StyleSheet.create({
	screen: { flex: 1, backgroundColor: color.bg },
	content: { padding: space[4], gap: space[4], paddingBottom: space[10] },
	profile: { flexDirection: "row", alignItems: "center", gap: space[4] },
	who: { flex: 1, minWidth: 0, gap: space[1] },
	muted: { ...text.body, color: color.ink2 },
	buttons: { gap: space[1] },
	error: { ...text.body, color: color.error },
	section: {
		gap: space[3],
		padding: space[4],
		borderRadius: radius.xl,
		borderWidth: 1,
		borderColor: color.line,
		backgroundColor: color.bg2,
	},
	version: { textAlign: "center" },
});
