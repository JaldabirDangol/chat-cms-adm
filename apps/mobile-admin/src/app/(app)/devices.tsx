/**
 * Signed-in devices (plan §5.7, docs/api/profile-v1.md): every browser and phone signed
 * in with this login, with "Sign out" for each, so a lost phone can be cut off from here.
 */
import { listMySessions, revokeSession } from "@lqz/chat-core/api/endpoints";
import { type DeviceSession, deviceLabel } from "@lqz/chat-core/api/schemas";
import { lastUsedLabel } from "@lqz/chat-core/chat/inbox";
import { useHaptics } from "@lqz/mobile-kit";
import { color, space, text } from "@lqz/mobile-kit/theme";
import { Button, ConfirmDialog, StateView } from "@lqz/mobile-kit/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { FlatList, RefreshControl, StyleSheet, Text, View } from "react-native";
import { useSession } from "../../auth/SessionProvider";
import { useInbox } from "../../inbox/InboxProvider";
import { inboxKeys } from "../../inbox/inboxQueries";
import { errorText } from "../../lib/errors";
import { BackButton } from "../../ui/BackButton";
import { ScreenHeader } from "../../ui/ScreenHeader";

export default function DevicesScreen() {
	const { user } = useInbox();
	const { revoked } = useSession();
	const haptics = useHaptics();
	const qc = useQueryClient();
	const key = inboxKeys.devices(user.id);
	const sessions = useQuery({
		queryKey: key,
		queryFn: ({ signal }) => listMySessions(signal),
	});
	const [target, setTarget] = useState<DeviceSession | null>(null);
	const revoke = useMutation({
		mutationFn: (s: DeviceSession) => revokeSession(s.id),
		onSuccess: (_, s) => {
			setTarget(null);
			haptics.play("success");
			if (s.current) {
				revoked();
				return;
			}
			qc.setQueryData<DeviceSession[]>(key, (list) =>
				list?.filter((x) => x.id !== s.id),
			);
		},
		onError: () => haptics.play("error"),
	});
	const now = new Date();

	return (
		<View style={styles.screen}>
			<ScreenHeader title="Signed-in devices" leading={<BackButton />} />
			{sessions.isPending ? (
				<StateView kind="loading" title="Loading the devices" />
			) : sessions.isError && !sessions.data ? (
				<StateView
					kind="error"
					title="Couldn’t load the devices"
					message={errorText(sessions.error)}
					onRetry={() => void sessions.refetch()}
				/>
			) : (
				<FlatList
					data={sessions.data}
					keyExtractor={(s) => s.id}
					contentContainerStyle={styles.content}
					refreshControl={
						<RefreshControl
							refreshing={sessions.isRefetching}
							onRefresh={() => void sessions.refetch()}
							tintColor={color.accent}
							colors={[color.accent]}
							progressBackgroundColor={color.bg2}
						/>
					}
					ListHeaderComponent={
						<Text style={styles.lead}>
							Every browser and phone signed in with this login. Sign out one
							you don’t recognise, or a lost phone. Changing the team password
							signs out all of them.
						</Text>
					}
					renderItem={({ item: s }) => (
						<View style={styles.item}>
							<View style={styles.grow}>
								<Text style={text.bodyStrong} numberOfLines={1}>
									{deviceLabel(s)}
								</Text>
								<Text style={styles.meta}>
									{s.current ? "This phone · " : ""}
									{s.client === "mobile" ? "App" : "Web"} ·{" "}
									{lastUsedLabel(s.lastSeenAt, now)}
								</Text>
							</View>
							<Button
								label="Sign out"
								variant="secondary"
								accessibilityHint={`Signs out ${deviceLabel(s)}`}
								onPress={() => {
									revoke.reset();
									setTarget(s);
								}}
							/>
						</View>
					)}
				/>
			)}
			<ConfirmDialog
				open={target !== null}
				title={
					target?.current
						? "Sign out this phone?"
						: `Sign out ${target ? deviceLabel(target) : ""}?`
				}
				confirmLabel="Sign out"
				busy={revoke.isPending}
				error={revoke.isError ? errorText(revoke.error) : null}
				onConfirm={() => target && revoke.mutate(target)}
				onCancel={() => setTarget(null)}
			>
				{target?.current
					? "You’ll need the team password to sign in again. Replies that haven’t been sent are deleted."
					: "That device is signed out right away and needs the password to sign in again."}
			</ConfirmDialog>
		</View>
	);
}

const styles = StyleSheet.create({
	screen: { flex: 1, backgroundColor: color.bg },
	content: { padding: space[4], paddingBottom: space[10] },
	lead: { ...text.body, color: color.ink2, marginBottom: space[4] },
	item: {
		flexDirection: "row",
		alignItems: "center",
		gap: space[3],
		paddingVertical: space[3],
		borderTopWidth: StyleSheet.hairlineWidth,
		borderTopColor: color.line,
	},
	grow: { flex: 1, minWidth: 0 },
	meta: { ...text.body, fontSize: 13, lineHeight: 18, color: color.ink2 },
});
