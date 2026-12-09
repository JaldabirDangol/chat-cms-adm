/**
 * Customer panel (plan §7b), a native sheet over the conversation, with the same facts
 * and rules as the web inbox's CustomerPanel + CustomerNotes + ScamAlert
 * (docs/api/notes-v1.md): who it is, online or not, assignee, nickname and team note
 * (agents only, never shown to the customer), the customer's own note (read-only), and
 * marking as scammer with an optional reason.
 */
import { setCustomerNotes, setScamAlert } from "@lqz/chat-core/api/endpoints";
import {
	type CustomerProfile,
	MAX_NICKNAME_LENGTH,
	MAX_NOTE_LENGTH,
	MAX_SCAM_REASON_LENGTH,
	type CustomerNotes as Notes,
} from "@lqz/chat-core/api/schemas";
import { useHaptics } from "@lqz/mobile-kit";
import { Avatar } from "@lqz/mobile-kit/chat";
import {
	color,
	MIN_TOUCH,
	radius,
	space,
	text,
	withAlpha,
} from "@lqz/mobile-kit/theme";
import {
	Button,
	ConfirmDialog,
	StateView,
	useKeyboardHeight,
} from "@lqz/mobile-kit/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { type ReactNode, useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import Animated, {
	useAnimatedStyle,
	useSharedValue,
	withSequence,
	withSpring,
	withTiming,
} from "react-native-reanimated";
import { useCustomerOnline, useInbox } from "../../../inbox/InboxProvider";
import { findInLists, patchConversation } from "../../../inbox/inboxCache";
import {
	conversationQuery,
	customerQuery,
	inboxKeys,
} from "../../../inbox/inboxQueries";
import { CustomerCashoutSection } from "../../../cashout/CustomerCashoutSection";
import { errorText } from "../../../lib/errors";

const dateFmt = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
const dateTimeFmt = new Intl.DateTimeFormat(undefined, {
	dateStyle: "medium",
	timeStyle: "short",
});
const fmt = (iso: string | null, withTime = false) =>
	iso ? (withTime ? dateTimeFmt : dateFmt).format(new Date(iso)) : "—";
export default function CustomerSheet() {
	const { id } = useLocalSearchParams<{ id: string }>();
	const { user } = useInbox();
	const qc = useQueryClient();
	const conversation = useQuery({
		...conversationQuery(user.id, id),
		initialData: () => findInLists(qc, user.id, id),
		initialDataUpdatedAt: 0,
	});
	const conv = conversation.data;
	const customer = useQuery({
		...customerQuery(user.id, conv?.customer.id ?? ""),
		enabled: Boolean(conv),
	});
	const online = useCustomerOnline(conv?.customer.id ?? "");
	// Shorter list above the keyboard: Android then scrolls the focused field into view.
	const keyboard = useKeyboardHeight();

	if (!conv) {
		return (
			<View style={styles.screen}>
				{conversation.isError ? (
					<StateView
						kind="error"
						title="Couldn’t load the customer"
						onRetry={() => void conversation.refetch()}
					/>
				) : (
					<StateView kind="loading" title="Loading" />
				)}
			</View>
		);
	}
	const c = conv.customer;
	const a = conv.assignedAgent;

	return (
		<ScrollView
			style={[styles.screen, { marginBottom: keyboard }]}
			contentContainerStyle={styles.content}
			keyboardShouldPersistTaps="handled"
		>
			<View style={styles.who}>
				<Avatar name={c.name} uri={c.avatarUrl} size={72} />
				<View style={styles.nameRow}>
					<Text
						style={[text.title, styles.center, c.scamAlert && styles.scamName]}
						accessibilityRole="header"
					>
						{c.nickname ?? c.name}
					</Text>
					{c.scamAlert ? <ScamStamp /> : null}
				</View>
				{c.nickname ? <Text style={styles.muted}>{c.name}</Text> : null}
				<Text style={styles.muted} selectable>
					{c.email}
				</Text>
			</View>

			<Section title="Conversation">
				<Fact label="Customer">
					<View style={styles.inline}>
						<View
							style={[
								styles.dot,
								{ backgroundColor: online ? color.success : color.ink3 },
							]}
						/>
						<Text style={text.body}>
							{online ? "Online — chat open" : "Offline"}
						</Text>
					</View>
				</Fact>
				<Fact label="Assignee">
					<Text style={[text.body, !a && styles.muted]}>
						{a ? (a.id === user.id ? "You" : a.name) : "Unassigned"}
					</Text>
				</Fact>
				<Fact label="Last activity">
					<Text style={text.body}>{fmt(conv.lastMessageAt, true)}</Text>
				</Fact>
			</Section>

			<Section title="Customer">
				{customer.isPending ? (
					<Text style={styles.muted}>Loading…</Text>
				) : customer.isError ? (
					<View style={styles.gap}>
						<Text style={styles.muted}>Couldn’t load the profile.</Text>
						<Button
							label="Retry"
							variant="secondary"
							onPress={() => void customer.refetch()}
						/>
					</View>
				) : (
					<>
						<Fact label="Customer since">
							<Text style={text.body}>{fmt(customer.data.createdAt)}</Text>
						</Fact>
						<Fact label="First contact">
							<Text style={text.body}>
								{fmt(customer.data.firstMessageAt, true)}
							</Text>
						</Fact>
						<Fact label="Messages">
							<Text style={text.body}>
								{customer.data.messageCount.toLocaleString()}
							</Text>
						</Fact>
					</>
				)}
			</Section>

			{customer.data ? (
				<CustomerCashoutSection customer={customer.data} />
			) : null}

			{customer.data ? (
				<NotesSection
					customerId={c.id}
					conversationId={conv.id}
					notes={customer.data.notes}
				/>
			) : null}
		</ScrollView>
	);
}

function NotesSection({
	customerId,
	conversationId,
	notes,
}: {
	customerId: string;
	conversationId: string;
	notes: Notes;
}) {
	const { user } = useInbox();
	const qc = useQueryClient();
	const haptics = useHaptics();
	const [nickname, setNickname] = useState(notes.nickname ?? "");
	const [agentNote, setAgentNote] = useState(notes.agentNote ?? "");
	useEffect(() => setNickname(notes.nickname ?? ""), [notes.nickname]);
	useEffect(() => setAgentNote(notes.agentNote ?? ""), [notes.agentNote]);

	const storeNotes = (next: Notes) => {
		qc.setQueryData<CustomerProfile>(
			inboxKeys.customer(user.id, customerId),
			(p) => (p ? { ...p, notes: next } : p),
		);
		patchConversation(qc, user.id, conversationId, (c) => ({
			...c,
			customer: {
				...c.customer,
				nickname: next.nickname,
				scamAlert: next.scamAlert !== null,
			},
		}));
	};

	const save = useMutation({
		mutationFn: (patch: {
			nickname?: string | null;
			agentNote?: string | null;
		}) => setCustomerNotes(customerId, patch),
		onSuccess: (next) => {
			storeNotes(next);
			haptics.play("commit");
		},
		onError: () => haptics.play("error"),
	});

	const nicknameDirty = nickname.trim() !== (notes.nickname ?? "");
	const noteDirty = agentNote.trim() !== (notes.agentNote ?? "");

	return (
		<>
			<Section title="Scam alert">
				<ScamControl
					customerId={customerId}
					alert={notes.scamAlert}
					onSaved={storeNotes}
				/>
			</Section>
			<Section title="Notes (team only)">
				<Text style={styles.fieldLabel}>Nickname</Text>
				<TextInput
					value={nickname}
					onChangeText={setNickname}
					maxLength={MAX_NICKNAME_LENGTH}
					placeholder="Add a nickname"
					placeholderTextColor={color.ink3}
					accessibilityLabel="Nickname"
					style={styles.input}
				/>
				{nicknameDirty ? (
					<Button
						label="Save nickname"
						variant="secondary"
						busy={save.isPending && save.variables?.nickname !== undefined}
						onPress={() => save.mutate({ nickname: nickname.trim() || null })}
					/>
				) : null}
				<Text style={styles.fieldLabel}>Team note</Text>
				<TextInput
					value={agentNote}
					onChangeText={setAgentNote}
					maxLength={MAX_NOTE_LENGTH}
					multiline
					placeholder="Only the team sees this"
					placeholderTextColor={color.ink3}
					accessibilityLabel="Team note"
					style={[styles.input, styles.multiline]}
				/>
				{notes.agentNoteUpdatedAt ? (
					<Text style={text.caption}>
						{notes.agentNoteUpdatedBy
							? `${notes.agentNoteUpdatedBy.id === user.id ? "You" : notes.agentNoteUpdatedBy.name} · `
							: ""}
						{fmt(notes.agentNoteUpdatedAt, true)}
					</Text>
				) : null}
				{noteDirty ? (
					<Button
						label="Save note"
						variant="secondary"
						busy={save.isPending && save.variables?.agentNote !== undefined}
						onPress={() => save.mutate({ agentNote: agentNote.trim() || null })}
					/>
				) : null}
				{save.isError ? (
					<Text style={styles.error} accessibilityLiveRegion="polite">
						{errorText(save.error)}
					</Text>
				) : null}
			</Section>
			<Section title="Customer’s note">
				{notes.customerNote ? (
					<>
						<Text style={[text.body, styles.quote]} selectable>
							{notes.customerNote}
						</Text>
						{notes.customerNoteUpdatedAt ? (
							<Text style={text.caption}>
								Written by the customer ·{" "}
								{fmt(notes.customerNoteUpdatedAt, true)}
							</Text>
						) : null}
					</>
				) : (
					<Text style={styles.muted}>The customer hasn’t written a note.</Text>
				)}
			</Section>
		</>
	);
}

/** Flag / unflag as scammer with a confirmation sheet (warning haptic, badge stamps in). */
function ScamControl({
	customerId,
	alert,
	onSaved,
}: {
	customerId: string;
	alert: Notes["scamAlert"];
	onSaved: (notes: Notes) => void;
}) {
	const haptics = useHaptics();
	const [confirm, setConfirm] = useState<"flag" | "unflag" | null>(null);
	const [reason, setReason] = useState("");
	const save = useMutation({
		mutationFn: (v: { flagged: boolean; reason?: string | null }) =>
			setScamAlert(customerId, v.flagged, v.reason),
		onSuccess: (notes, v) => {
			if (v.flagged) haptics.play("warning");
			onSaved(notes);
			setConfirm(null);
		},
		onError: () => haptics.play("error"),
	});

	return (
		<View style={styles.gap}>
			{alert ? (
				<>
					<Text style={[text.body, styles.scamName]}>
						Flagged
						{alert.flaggedBy ? ` by ${alert.flaggedBy.name}` : ""} ·{" "}
						{fmt(alert.flaggedAt, true)}
					</Text>
					{alert.reason ? (
						<Text style={[text.body, styles.quote]}>{alert.reason}</Text>
					) : null}
				</>
			) : (
				<Text style={styles.muted}>
					Only the team sees this. Their name turns red in the inbox.
				</Text>
			)}
			<View style={styles.row}>
				<Button
					label={alert ? "Edit reason" : "Mark as scammer"}
					variant={alert ? "secondary" : "danger"}
					onPress={() => {
						save.reset();
						setReason(alert?.reason ?? "");
						setConfirm("flag");
					}}
					style={styles.grow}
				/>
				{alert ? (
					<Button
						label="Remove"
						variant="quiet"
						onPress={() => {
							save.reset();
							setConfirm("unflag");
						}}
					/>
				) : null}
			</View>
			<ConfirmDialog
				open={confirm !== null}
				title={
					confirm === "unflag"
						? "Remove the scam alert?"
						: alert
							? "Scam alert reason"
							: "Mark as scammer?"
				}
				confirmLabel={
					confirm === "unflag"
						? "Remove alert"
						: alert
							? "Save reason"
							: "Mark as scammer"
				}
				danger={confirm === "flag" && !alert}
				busy={save.isPending}
				error={save.isError ? errorText(save.error) : null}
				onConfirm={() =>
					confirm === "unflag"
						? save.mutate({ flagged: false })
						: save.mutate({ flagged: true, reason: reason.trim() || null })
				}
				onCancel={() => setConfirm(null)}
			>
				{confirm === "unflag" ? (
					"Their name goes back to normal in the inbox."
				) : (
					<View style={styles.gap}>
						<Text style={styles.muted}>
							Only the team sees this. Add a reason (optional).
						</Text>
						<TextInput
							value={reason}
							onChangeText={setReason}
							maxLength={MAX_SCAM_REASON_LENGTH}
							multiline
							placeholder="Reason (optional)"
							placeholderTextColor={color.ink3}
							accessibilityLabel="Reason"
							style={[styles.input, styles.multiline]}
						/>
					</View>
				)}
			</ConfirmDialog>
		</View>
	);
}

/** The SCAM badge stamps in (1.2 → 1) with one red ring pulse, like the web alert ring. */
function ScamStamp() {
	const scale = useSharedValue(1.2);
	const ring = useSharedValue(0.8);
	useEffect(() => {
		scale.value = withSpring(1, { damping: 12, stiffness: 260 });
		ring.value = withSequence(
			withTiming(0.8, { duration: 0 }),
			withTiming(0, { duration: 700 }),
		);
	}, [scale, ring]);
	const badge = useAnimatedStyle(() => ({
		transform: [{ scale: scale.value }],
	}));
	const pulse = useAnimatedStyle(() => ({
		opacity: ring.value,
		transform: [{ scale: 1 + (0.8 - ring.value) * 0.6 }],
	}));
	return (
		<View>
			<Animated.View style={[StyleSheet.absoluteFill, styles.ring, pulse]} />
			<Animated.View style={[styles.stamp, badge]}>
				<Text style={styles.stampText}>SCAM</Text>
			</Animated.View>
		</View>
	);
}

function Section({ title, children }: { title: string; children: ReactNode }) {
	return (
		<View style={styles.section}>
			<Text style={text.label} accessibilityRole="header">
				{title}
			</Text>
			{children}
		</View>
	);
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
	return (
		<View style={styles.fact}>
			<Text style={styles.factLabel}>{label}</Text>
			<View style={styles.grow}>{children}</View>
		</View>
	);
}

const styles = StyleSheet.create({
	screen: { flex: 1, backgroundColor: color.bg2 },
	content: { padding: space[4], paddingBottom: space[10], gap: space[5] },
	who: { alignItems: "center", gap: space[1], paddingTop: space[2] },
	nameRow: { flexDirection: "row", alignItems: "center", gap: space[2] },
	center: { textAlign: "center" },
	muted: { ...text.body, color: color.ink2 },
	scamName: { color: color.error },
	section: {
		gap: space[2],
		paddingTop: space[4],
		borderTopWidth: StyleSheet.hairlineWidth,
		borderTopColor: color.line,
	},
	fact: { flexDirection: "row", gap: space[3], alignItems: "center" },
	factLabel: { ...text.body, color: color.ink2, width: 120 },
	grow: { flex: 1 },
	inline: { flexDirection: "row", alignItems: "center", gap: space[2] },
	dot: { width: 8, height: 8, borderRadius: 4 },
	gap: { gap: space[2] },
	row: { flexDirection: "row", alignItems: "center", gap: space[2] },
	fieldLabel: { ...text.caption, fontSize: 12, marginTop: space[1] },
	input: {
		...text.body,
		minHeight: MIN_TOUCH,
		paddingHorizontal: space[3],
		paddingVertical: space[2],
		borderRadius: radius.md,
		borderWidth: 1,
		borderColor: color.lineStrong,
		backgroundColor: color.surface,
	},
	multiline: { minHeight: 96, textAlignVertical: "top" },
	quote: {
		padding: space[3],
		borderRadius: radius.md,
		borderWidth: 1,
		borderColor: color.line,
		backgroundColor: color.bg,
	},
	error: { ...text.body, color: color.error },
	stamp: {
		paddingHorizontal: 6,
		paddingVertical: 2,
		borderRadius: radius.sm,
		backgroundColor: withAlpha(color.error, 0.16),
		borderWidth: 1,
		borderColor: color.error,
	},
	stampText: { ...text.caption, color: color.error, letterSpacing: 1 },
	ring: { borderRadius: radius.sm, borderWidth: 2, borderColor: color.error },
});
