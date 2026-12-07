/**
 * Write and send a chat message or email to the picked quiet players
 * (docs/api/outreach-v1.md), as in the web inbox. Saved messages can be used, saved,
 * changed and deleted here.
 */
import {
	createMessageTemplate,
	deleteMessageTemplate,
	listMessageTemplates,
	sendOutreach,
	updateMessageTemplate,
} from "@lqz/chat-core/api/endpoints";
import type {
	MessageTemplate,
	OutreachChannel,
	OutreachResult,
	QuietCustomer,
} from "@lqz/chat-core/api/schemas";
import { fillName } from "@lqz/chat-core/chat/outreach";
import { color, radius, space, text } from "@lqz/mobile-kit/theme";
import { Button, ConfirmDialog } from "@lqz/mobile-kit/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { StyleSheet, Switch, Text, View } from "react-native";
import { errorText } from "../lib/errors";
import { Chips } from "../ui/Chips";
import { Field } from "../ui/Field";
import { FullModal } from "../ui/FullModal";
import { inboxKeys } from "./inboxQueries";

const NEW = "";

export function OutreachComposer({
	uid,
	open,
	channel,
	recipients,
	onSent,
	onClose,
}: {
	uid: string;
	open: boolean;
	channel: OutreachChannel;
	recipients: QuietCustomer[];
	onSent: (results: OutreachResult[]) => void;
	onClose: () => void;
}) {
	const qc = useQueryClient();
	const templates = useQuery({
		queryKey: inboxKeys.templates(uid),
		queryFn: ({ signal }) => listMessageTemplates(signal),
		staleTime: 60_000,
		enabled: open,
	});
	const [templateId, setTemplateId] = useState(NEW);
	const [subject, setSubject] = useState("");
	const [body, setBody] = useState("");
	const [saveNew, setSaveNew] = useState(false);
	const [title, setTitle] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);
	const [confirmDelete, setConfirmDelete] = useState(false);

	const isEmail = channel === "email";
	const chosen = templates.data?.find((t) => t.id === templateId) ?? null;
	const changed =
		chosen !== null &&
		(chosen.body !== body.trim() || (chosen.subject ?? "") !== subject.trim());
	const none = recipients.length === 0;
	const ready =
		!none &&
		body.trim().length > 0 &&
		(!isEmail || subject.trim().length > 0) &&
		(!saveNew || title.trim().length > 0);
	const refresh = () =>
		qc.invalidateQueries({ queryKey: inboxKeys.templates(uid) });
	const fail = (e: unknown) => setError(errorText(e));

	const send = useMutation({
		mutationFn: async () => {
			if (saveNew) {
				await createMessageTemplate({
					title: title.trim(),
					subject: subject.trim() || null,
					body,
				});
				void refresh();
			}
			return sendOutreach({
				channel,
				customerIds: recipients.map((r) => r.id),
				subject: isEmail ? subject : null,
				body,
			});
		},
		onSuccess: (results) => {
			setBody("");
			setSubject("");
			setTemplateId(NEW);
			setSaveNew(false);
			setTitle("");
			onSent(results);
		},
		onError: fail,
	});
	const update = useMutation({
		mutationFn: (t: MessageTemplate) =>
			updateMessageTemplate(t.id, {
				title: t.title,
				subject: subject.trim() || null,
				body,
			}),
		onSuccess: (t) => {
			setNotice(`Saved changes to “${t.title}”.`);
			void refresh();
		},
		onError: fail,
	});
	const remove = useMutation({
		mutationFn: (t: MessageTemplate) => deleteMessageTemplate(t.id),
		onSuccess: () => {
			setConfirmDelete(false);
			setTemplateId(NEW);
			setNotice("Saved message deleted.");
			void refresh();
		},
		onError: (e) => {
			setConfirmDelete(false);
			fail(e);
		},
	});
	const busy = send.isPending || update.isPending || remove.isPending;
	const first = recipients[0];
	const chips = [
		{ key: NEW, label: "New" },
		...(templates.data ?? []).map((t) => ({ key: t.id, label: t.title })),
	];

	return (
		<FullModal
			open={open}
			title={
				none
					? isEmail
						? "Write an email"
						: "Write a message"
					: `${isEmail ? "Email" : "Message"} ${recipients.length} ${
							recipients.length === 1 ? "player" : "players"
						}`
			}
			onClose={() => {
				if (!busy) onClose();
			}}
		>
			{none ? (
				<Text style={text.bodyStrong}>
					No players picked yet. Write your text, close this, tick players on
					the list, then open it again: your text is kept.
				</Text>
			) : null}
			<Text style={styles.muted}>
				{isEmail
					? "Each player gets their own email from the support address, with a link to stop these emails."
					: "Each player gets it in their chat, as a reply from the team."}
			</Text>

			<View style={styles.block}>
				<Text style={styles.label}>Saved messages</Text>
				{templates.isError ? (
					<Text style={styles.muted}>Couldn’t load saved messages.</Text>
				) : (
					<Chips
						label="Saved messages"
						items={chips}
						selected={templateId}
						onSelect={(k) => {
							setTemplateId(k);
							setNotice(null);
							const t = templates.data?.find((x) => x.id === k);
							if (t) {
								setBody(t.body);
								setSubject(t.subject ?? "");
							}
						}}
					/>
				)}
				{chosen ? (
					<View style={styles.row}>
						{changed ? (
							<Button
								label="Save changes"
								variant="secondary"
								busy={update.isPending}
								disabled={busy || !body.trim()}
								onPress={() => update.mutate(chosen)}
							/>
						) : null}
						<Button
							label="Delete"
							variant="secondary"
							disabled={busy}
							onPress={() => setConfirmDelete(true)}
						/>
					</View>
				) : null}
			</View>

			{isEmail ? (
				<Field
					label="Subject"
					value={subject}
					onChangeText={setSubject}
					maxLength={150}
				/>
			) : null}
			<Field
				label={`Message (${body.length} / 4000)`}
				value={body}
				onChangeText={setBody}
				maxLength={4000}
				multiline
				style={styles.body}
			/>
			<Text style={styles.hint}>
				Type {"{name}"} where the player’s name should go.
			</Text>

			{first && body.includes("{name}") ? (
				<View style={styles.preview}>
					<Text style={styles.label}>Preview for {first.name}</Text>
					{isEmail && subject ? (
						<Text style={text.bodyStrong}>{fillName(subject, first.name)}</Text>
					) : null}
					<Text style={styles.muted}>{fillName(body, first.name)}</Text>
				</View>
			) : null}

			<View style={styles.switchRow}>
				<Text style={[text.body, styles.grow]}>
					Save as a new saved message
				</Text>
				<Switch
					value={saveNew}
					onValueChange={setSaveNew}
					accessibilityLabel="Save as a new saved message"
					trackColor={{ true: color.accent, false: color.lineStrong }}
				/>
			</View>
			{saveNew ? (
				<Field
					label="Name of the saved message"
					value={title}
					onChangeText={setTitle}
					maxLength={60}
					placeholder="e.g. We miss you"
				/>
			) : null}

			{notice ? <Text style={styles.muted}>{notice}</Text> : null}
			{error ? (
				<Text style={styles.error} accessibilityLiveRegion="polite">
					{error}
				</Text>
			) : null}
			<Button
				label={
					none
						? "Pick players to send"
						: isEmail
							? `Send ${recipients.length === 1 ? "email" : `${recipients.length} emails`}`
							: `Send to ${recipients.length === 1 ? "1 player" : `${recipients.length} players`}`
				}
				busy={send.isPending}
				disabled={!ready || busy}
				onPress={() => {
					setError(null);
					send.mutate();
				}}
			/>

			<ConfirmDialog
				open={confirmDelete && chosen !== null}
				title={`Delete “${chosen?.title ?? ""}”?`}
				confirmLabel="Delete"
				danger
				busy={remove.isPending}
				onConfirm={() => {
					if (chosen) remove.mutate(chosen);
				}}
				onCancel={() => setConfirmDelete(false)}
			>
				<Text style={styles.muted}>
					The saved message is removed for the whole team.
				</Text>
			</ConfirmDialog>
		</FullModal>
	);
}

const styles = StyleSheet.create({
	block: { gap: space[2] },
	label: { ...text.caption, fontSize: 12, lineHeight: 16 },
	muted: { ...text.body, fontSize: 14, color: color.ink2 },
	hint: { ...text.body, fontSize: 13, color: color.ink2, marginTop: -space[2] },
	row: { flexDirection: "row", gap: space[2], flexWrap: "wrap" },
	body: { minHeight: 140 },
	preview: {
		gap: space[1],
		padding: space[3],
		borderRadius: radius.md,
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: color.line,
		backgroundColor: color.bg2,
	},
	switchRow: { flexDirection: "row", alignItems: "center", gap: space[3] },
	grow: { flex: 1 },
	error: { ...text.body, fontSize: 14, color: color.error },
});
