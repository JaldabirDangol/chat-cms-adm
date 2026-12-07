import {
	type ComponentRef,
	type ReactNode,
	type Ref,
	useImperativeHandle,
	useRef,
	useState,
} from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import Animated, {
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withSequence,
	withSpring,
	withTiming,
} from "react-native-reanimated";
import { PressableScale } from "../motion/PressableScale";
import { springConfig } from "../motion/presets";
import { useHaptics } from "../provider";
import { color, MIN_TOUCH, radius, space, text } from "../theme/tokens";
import { useKeyboardHeight } from "../ui/useKeyboardHeight";
import { composerState } from "./composerState";

const MAX_LINES = 6;
const INPUT_MIN = 42;

export type ComposerHandle = { focus: () => void };

export type ComposerProps = {
	/** Returns a validation message, or null when the message was queued. */
	onSend: (text: string) => string | null;
	/** Accessible name of the text field. */
	label: string;
	placeholder?: string;
	/** Every edit, with whether the draft has text (drives typing frames). */
	onDraftChange?: (hasText: boolean) => void;
	/** Blur, send or clear: the user stopped typing. */
	onStopTyping?: () => void;
	/** Left of the field (the attach button, step 8). */
	accessory?: ReactNode;
	/** Files are attached (a message may be files only). */
	attachments?: number;
	/** Something blocks sending (uploads in progress or failed). */
	blocked?: boolean;
	/** Extra status line (e.g. "Uploading…"), shown when there is no error. */
	status?: string | null;
	/** Bottom safe-area inset when the keyboard is closed. */
	bottomInset?: number;
	handle?: Ref<ComposerHandle>;
};

/**
 * Message composer. Sending never blocks: the message goes to the outbox and appears at
 * once, the field clears in the same frame and keeps focus. Return adds a line (phones);
 * the send button sends. Mirrors packages/chat-ui/src/Composer.tsx without the
 * desktop-only parts (Enter to send, emoji popover, drag and drop).
 */
export function Composer({
	onSend,
	label,
	placeholder = "Write a message…",
	onDraftChange,
	onStopTyping,
	accessory,
	attachments = 0,
	blocked = false,
	status = null,
	bottomInset = 0,
	handle,
}: ComposerProps) {
	const keyboard = useKeyboardHeight();
	const [draft, setDraft] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [focused, setFocused] = useState(false);
	const input = useRef<ComponentRef<typeof TextInput>>(null);
	const haptics = useHaptics();
	const reduced = useReducedMotion();
	const state = composerState(draft, { attachments, blocked });

	useImperativeHandle(handle, () => ({ focus: () => input.current?.focus() }));

	// The send button lifts and settles after a send.
	const lift = useSharedValue(0);
	const liftStyle = useAnimatedStyle(() => ({
		transform: [{ translateY: lift.value }],
	}));

	const update = (value: string) => {
		setDraft(value);
		if (error) setError(null);
		if (value.trim().length > 0) onDraftChange?.(true);
		else onStopTyping?.();
	};

	const send = () => {
		if (!state.canSend) return;
		const problem = onSend(draft);
		if (problem) {
			setError(problem);
			haptics.play("error");
			return;
		}
		haptics.play("send");
		setDraft("");
		setError(null);
		onStopTyping?.();
		if (!reduced) {
			lift.value = withSequence(
				withTiming(-3, { duration: 80 }),
				withSpring(0, springConfig("snappy")),
			);
		}
	};

	const line = error ?? status;
	const lineHeight = text.body.lineHeight;

	return (
		<View
			style={[
				styles.wrap,
				{ paddingBottom: space[2] + (keyboard > 0 ? 0 : bottomInset) },
			]}
		>
			<View style={styles.row}>
				{accessory}
				<View style={[styles.field, focused && styles.fieldFocused]}>
					<TextInput
						ref={input}
						value={draft}
						onChangeText={update}
						onFocus={() => setFocused(true)}
						onBlur={() => {
							setFocused(false);
							onStopTyping?.();
						}}
						multiline
						placeholder={placeholder}
						placeholderTextColor={color.ink3}
						selectionColor={color.accent2}
						cursorColor={color.accent2}
						accessibilityLabel={label}
						accessibilityHint={line ?? undefined}
						style={[
							styles.input,
							{ maxHeight: MAX_LINES * lineHeight + (INPUT_MIN - lineHeight) },
						]}
						textAlignVertical="center"
						keyboardAppearance="dark"
					/>
				</View>
				<Animated.View style={liftStyle}>
					<PressableScale
						onPress={send}
						disabled={!state.canSend}
						scaleTo={0.9}
						style={[styles.send, !state.canSend && styles.sendDisabled]}
						accessibilityRole="button"
						accessibilityLabel="Send message"
						hitSlop={4}
					>
						<SendGlyph disabled={!state.canSend} />
					</PressableScale>
				</Animated.View>
			</View>
			{(line || state.counter) && (
				<View style={styles.meta}>
					<Text
						style={[text.caption, (error || state.over) && styles.error]}
						accessibilityLiveRegion="polite"
					>
						{line ?? ""}
					</Text>
					{state.counter && (
						<Text style={[text.caption, state.over && styles.error]}>
							{state.counter}
						</Text>
					)}
				</View>
			)}
		</View>
	);
}

/** An up arrow drawn with views (no icon font or SVG dependency). */
function SendGlyph({ disabled }: { disabled: boolean }) {
	const tint = disabled ? color.ink2 : color.bg;
	return (
		<View style={styles.glyph} accessible={false}>
			<View style={[styles.head, { borderColor: tint }]} />
			<View style={[styles.stem, { backgroundColor: tint }]} />
		</View>
	);
}

const styles = StyleSheet.create({
	wrap: {
		borderTopWidth: StyleSheet.hairlineWidth,
		borderTopColor: color.line,
		backgroundColor: color.bg,
		paddingHorizontal: space[2],
		paddingTop: space[2],
	},
	row: { flexDirection: "row", alignItems: "flex-end", gap: space[1] },
	field: {
		flex: 1,
		minWidth: 0,
		borderRadius: 22,
		borderWidth: 1,
		borderColor: color.lineStrong,
		backgroundColor: color.surface,
	},
	fieldFocused: { borderColor: color.accent2 },
	input: {
		...text.body,
		minHeight: INPUT_MIN,
		paddingHorizontal: space[4],
		paddingTop: 10,
		paddingBottom: 10,
	},
	send: {
		width: MIN_TOUCH,
		height: MIN_TOUCH,
		borderRadius: radius.full,
		alignItems: "center",
		justifyContent: "center",
		backgroundColor: color.accent,
	},
	sendDisabled: { backgroundColor: color.surface },
	glyph: { width: 16, height: 18, alignItems: "center" },
	head: {
		width: 11,
		height: 11,
		borderTopWidth: 2.5,
		borderLeftWidth: 2.5,
		transform: [{ translateY: 3 }, { rotate: "45deg" }],
	},
	stem: { width: 2.5, height: 12, marginTop: -4, borderRadius: 1 },
	meta: {
		flexDirection: "row",
		justifyContent: "space-between",
		gap: space[3],
		paddingHorizontal: space[2],
		paddingTop: space[1],
	},
	error: { color: color.error },
});
