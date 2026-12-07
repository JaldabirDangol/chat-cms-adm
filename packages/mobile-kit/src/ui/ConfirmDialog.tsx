import type { ReactNode } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { color, radius, space, text } from "../theme/tokens";
import { Button } from "./Button";
import { useKeyboardHeight } from "./useKeyboardHeight";

/**
 * A blocking confirmation (destructive actions): title, what happens, cancel + confirm.
 * The hardware back button and a tap outside cancel unless the action is running.
 */
export function ConfirmDialog({
	open,
	title,
	children,
	confirmLabel,
	cancelLabel = "Cancel",
	danger = true,
	confirmDisabled = false,
	busy = false,
	error = null,
	onConfirm,
	onCancel,
}: {
	open: boolean;
	title: string;
	children: ReactNode;
	confirmLabel: string;
	cancelLabel?: string;
	danger?: boolean;
	/** Something in the dialog must be filled in first. */
	confirmDisabled?: boolean;
	busy?: boolean;
	error?: string | null;
	onConfirm: () => void;
	onCancel: () => void;
}) {
	// Dialogs with a text field: stay in the part above the keyboard.
	const keyboard = useKeyboardHeight();
	const cancel = () => {
		if (!busy) onCancel();
	};
	return (
		<Modal
			visible={open}
			transparent
			animationType="fade"
			statusBarTranslucent
			navigationBarTranslucent
			onRequestClose={cancel}
		>
			<View style={[styles.backdrop, { paddingBottom: space[5] + keyboard }]}>
				<Pressable
					style={StyleSheet.absoluteFill}
					onPress={cancel}
					accessibilityLabel={cancelLabel}
					accessibilityRole="button"
				/>
				<View style={styles.card} accessibilityViewIsModal>
					<Text style={text.title} accessibilityRole="header">
						{title}
					</Text>
					<View style={styles.body}>
						{typeof children === "string" ? (
							<Text style={styles.text}>{children}</Text>
						) : (
							children
						)}
					</View>
					{error ? (
						<Text style={styles.error} accessibilityLiveRegion="assertive">
							{error}
						</Text>
					) : null}
					<View style={styles.actions}>
						<Button
							label={confirmLabel}
							variant={danger ? "danger" : "primary"}
							disabled={confirmDisabled}
							busy={busy}
							onPress={onConfirm}
						/>
						<Button
							label={cancelLabel}
							variant="secondary"
							disabled={busy}
							onPress={cancel}
						/>
					</View>
				</View>
			</View>
		</Modal>
	);
}

const styles = StyleSheet.create({
	backdrop: {
		flex: 1,
		justifyContent: "center",
		padding: space[5],
		backgroundColor: "rgba(8, 5, 12, 0.72)",
	},
	card: {
		borderRadius: radius.xl,
		borderWidth: 1,
		borderColor: color.lineStrong,
		backgroundColor: color.bg2,
		padding: space[5],
		gap: space[3],
	},
	body: { gap: space[2] },
	text: { ...text.body, color: color.ink2 },
	error: { ...text.body, color: color.error },
	actions: { gap: space[2], marginTop: space[2] },
});
