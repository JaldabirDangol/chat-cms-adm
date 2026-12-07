/**
 * "Delete old chat history" (docs/api/settings-v1.md), with the web inbox's rules: turning
 * deletion on or shortening the limit asks the agent to type the period first.
 */
import { setChatRetention } from "@lqz/chat-core/api/endpoints";
import {
	chatRetentionChoices,
	type Settings,
} from "@lqz/chat-core/api/schemas";
import {
	retentionLabel,
	shortensRetention,
} from "@lqz/chat-core/chat/retention";
import { useHaptics } from "@lqz/mobile-kit";
import { color, MIN_TOUCH, radius, space, text } from "@lqz/mobile-kit/theme";
import { Button, ConfirmDialog } from "@lqz/mobile-kit/ui";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useInbox } from "../inbox/InboxProvider";
import { inboxKeys } from "../inbox/inboxQueries";
import { errorText } from "../lib/errors";
import { Field } from "./Field";

type Months = Settings["chatRetentionMonths"];
const OPTIONS: Months[] = [null, ...chatRetentionChoices];

export function ChatHistory({ current }: { current: Settings }) {
	const { user } = useInbox();
	const qc = useQueryClient();
	const haptics = useHaptics();
	const saved = current.chatRetentionMonths;
	const [choice, setChoice] = useState<Months>(saved);
	const [confirming, setConfirming] = useState(false);
	const [typed, setTyped] = useState("");

	// Changed elsewhere (another agent, a refetch): follow it.
	useEffect(() => setChoice(saved), [saved]);

	const save = useMutation({
		mutationFn: (months: Months) => setChatRetention(months),
		onSuccess: (s) => {
			haptics.play("success");
			qc.setQueryData<Settings>(inboxKeys.settings(user.id), s);
			setConfirming(false);
		},
		onError: () => haptics.play("error"),
	});
	const phrase = choice === null ? "" : retentionLabel(choice);
	const submit = () => {
		save.reset();
		if (shortensRetention(saved, choice)) {
			setTyped("");
			setConfirming(true);
		} else {
			save.mutate(choice);
		}
	};

	return (
		<>
			<Text style={styles.muted}>
				Messages older than the limit are deleted for good, with their photos
				and files, in every chat. Customers, notes and the Gallery are kept.
			</Text>
			<View style={styles.options} accessibilityRole="radiogroup">
				{OPTIONS.map((m) => {
					const on = m === choice;
					return (
						<Pressable
							key={m ?? "off"}
							onPress={() => {
								haptics.play("select");
								setChoice(m);
							}}
							disabled={save.isPending}
							style={[styles.option, on && styles.optionOn]}
							accessibilityRole="radio"
							accessibilityState={{ checked: on }}
						>
							<Text style={[styles.optionText, on && styles.optionTextOn]}>
								{m === null ? "Keep forever" : retentionLabel(m)}
							</Text>
						</Pressable>
					);
				})}
			</View>
			<Text style={styles.now}>
				{saved === null
					? "Now: chat history is kept forever."
					: `Now: messages older than ${retentionLabel(saved)} are deleted.`}
			</Text>
			{save.isError && !confirming ? (
				<Text style={styles.error} accessibilityLiveRegion="polite">
					{errorText(save.error)}
				</Text>
			) : null}
			<Button
				label="Save"
				disabled={choice === saved}
				busy={save.isPending && !confirming}
				onPress={submit}
			/>
			<ConfirmDialog
				open={confirming}
				title={`Delete chat history older than ${phrase}?`}
				confirmLabel="Turn on deletion"
				confirmDisabled={typed.trim().toLowerCase() !== phrase}
				busy={save.isPending}
				error={save.isError ? errorText(save.error) : null}
				onConfirm={() => save.mutate(choice)}
				onCancel={() => setConfirming(false)}
			>
				<Text style={styles.muted}>
					Within the hour, every message older than {phrase} is deleted for
					good, with its photos and files, in all chats. This can’t be undone.
				</Text>
				<Field
					label={`Type “${phrase}” to confirm`}
					value={typed}
					onChangeText={setTyped}
					autoCapitalize="none"
					autoCorrect={false}
					autoComplete="off"
				/>
			</ConfirmDialog>
		</>
	);
}

const styles = StyleSheet.create({
	muted: { ...text.body, color: color.ink2 },
	options: {
		flexDirection: "row",
		flexWrap: "wrap",
		gap: space[2],
		marginTop: space[2],
	},
	option: {
		minHeight: MIN_TOUCH,
		justifyContent: "center",
		paddingHorizontal: space[4],
		borderRadius: radius.full,
		borderWidth: 1,
		borderColor: color.lineStrong,
	},
	optionOn: { borderColor: color.accent, backgroundColor: color.surface },
	optionText: { ...text.body, fontSize: 15, color: color.ink2 },
	optionTextOn: { ...text.bodyStrong, fontSize: 15, color: color.accent },
	now: { ...text.body, fontSize: 14, color: color.ink2 },
	error: { ...text.body, color: color.error },
});
