/**
 * DEVELOPMENT PREVIEW — sample data only, not connected to the API.
 *
 * Renders the shared thread and composer from @lqz/mobile-kit with the kit's sample
 * thread, from the customer's side or the team's (the team app, step 10, renders the same
 * component). Sent messages stay in this screen's memory. Development builds only
 * (src/app/dev-preview.tsx, opened from Account); the real chat is src/app/(tabs)/index.tsx.
 */
import type { ThreadMessage } from "@lqz/chat-core/chat/outbox";
import { useHaptics } from "@lqz/mobile-kit";
import { ChatThread, Composer } from "@lqz/mobile-kit/chat";
import { type SamplePerspective, sampleThread } from "@lqz/mobile-kit/dev";
import { PressableScale } from "@lqz/mobile-kit/motion";
import { color, MIN_TOUCH, radius, space, text } from "@lqz/mobile-kit/theme";
import { useMemo, useState } from "react";
import {
	KeyboardAvoidingView,
	Platform,
	StyleSheet,
	Text,
	View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export function KitPreview() {
	const insets = useSafeAreaInsets();
	const haptics = useHaptics();
	const [perspective, setPerspective] = useState<SamplePerspective>("customer");
	const [typing, setTyping] = useState(false);
	const sample = useMemo(
		() => sampleThread(new Date(), perspective),
		[perspective],
	);
	const [messages, setMessages] = useState<ThreadMessage[]>(sample.messages);
	const [seq, setSeq] = useState(0);

	const switchTo = (p: SamplePerspective) => {
		if (p === perspective) return;
		haptics.play("select");
		setPerspective(p);
		setMessages(sampleThread(new Date(), p).messages);
	};

	const me = sample.messages.find((m) => m.sender.id === sample.myId)?.sender;
	const other = sample.messages.find((m) => !sample.isOurs(m))?.sender;

	const send = (body: string) => {
		if (!me) return "Sample sender missing";
		const id = `preview-${seq}`;
		setSeq((n) => n + 1);
		setMessages((list) => [
			...list,
			{
				id,
				conversationId: "sample-conversation",
				clientId: id,
				sender: me,
				body: body.trim(),
				attachments: [],
				createdAt: new Date().toISOString(),
			},
		]);
		return null;
	};

	const confirm = (clientId: string) =>
		setMessages((list) =>
			list.map((m) =>
				m.clientId === clientId
					? { ...m, local: undefined, createdAt: new Date().toISOString() }
					: m,
			),
		);
	const discard = (clientId: string) =>
		setMessages((list) => list.filter((m) => m.clientId !== clientId));

	return (
		<KeyboardAvoidingView
			style={styles.screen}
			behavior={Platform.OS === "ios" ? "padding" : "height"}
		>
			<View style={[styles.header, { paddingTop: insets.top + space[2] }]}>
				<Text style={text.label}>Development preview · sample data</Text>
				<Text style={text.title}>Shared chat thread</Text>
				<View style={styles.chips}>
					<Chip
						label="Customer view"
						active={perspective === "customer"}
						onPress={() => switchTo("customer")}
					/>
					<Chip
						label="Team view"
						active={perspective === "team"}
						onPress={() => switchTo("team")}
					/>
					<Chip
						label="Typing"
						active={typing}
						onPress={() => {
							haptics.play("select");
							setTyping((t) => !t);
						}}
					/>
				</View>
			</View>
			<ChatThread
				key={perspective}
				messages={messages}
				myId={sample.myId}
				isOurs={sample.isOurs}
				seenId={sample.seenId}
				typing={typing && other ? [other.name] : []}
				groupLabel={
					perspective === "team"
						? (m, mine) => (mine ? m.sender.name : null)
						: undefined
				}
				startLabel="Start of the sample conversation"
				onRetry={confirm}
				onDiscard={discard}
			/>
			<Composer
				label="Sample message"
				placeholder="Write a sample message…"
				onSend={send}
				bottomInset={insets.bottom}
			/>
		</KeyboardAvoidingView>
	);
}

function Chip({
	label,
	active,
	onPress,
}: {
	label: string;
	active: boolean;
	onPress: () => void;
}) {
	return (
		<PressableScale
			onPress={onPress}
			accessibilityRole="button"
			accessibilityState={{ selected: active }}
			style={[styles.chip, active && styles.chipActive]}
		>
			<Text style={[styles.chipText, active && styles.chipTextActive]}>
				{label}
			</Text>
		</PressableScale>
	);
}

const styles = StyleSheet.create({
	screen: { flex: 1, backgroundColor: color.bg },
	header: {
		paddingHorizontal: space[4],
		paddingBottom: space[3],
		gap: space[1],
		borderBottomWidth: StyleSheet.hairlineWidth,
		borderBottomColor: color.line,
		backgroundColor: color.bg2,
	},
	chips: {
		flexDirection: "row",
		flexWrap: "wrap",
		gap: space[2],
		marginTop: space[2],
	},
	chip: {
		minHeight: MIN_TOUCH,
		paddingHorizontal: space[4],
		borderRadius: radius.full,
		justifyContent: "center",
		borderWidth: 1,
		borderColor: color.lineStrong,
	},
	chipActive: { backgroundColor: color.accent, borderColor: color.accent },
	chipText: { ...text.body, fontSize: 14 },
	chipTextActive: { color: color.bg, fontFamily: text.bodyStrong.fontFamily },
});
