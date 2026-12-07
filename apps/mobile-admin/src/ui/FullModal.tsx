import { PressableScale } from "@lqz/mobile-kit/motion";
import { color, MIN_TOUCH, space, text } from "@lqz/mobile-kit/theme";
import type { ReactNode } from "react";
import {
	KeyboardAvoidingView,
	Modal,
	ScrollView,
	StyleSheet,
	Text,
	View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/** A full-screen editor over a tab: title, Close, scrolling content above the keyboard. */
export function FullModal({
	open,
	title,
	onClose,
	children,
}: {
	open: boolean;
	title: string;
	onClose: () => void;
	children: ReactNode;
}) {
	const insets = useSafeAreaInsets();
	return (
		<Modal
			visible={open}
			animationType="slide"
			statusBarTranslucent
			navigationBarTranslucent
			onRequestClose={onClose}
		>
			<KeyboardAvoidingView style={styles.screen} behavior="padding">
				<View style={[styles.bar, { paddingTop: insets.top + space[1] }]}>
					<Text
						style={[text.title, styles.title]}
						numberOfLines={1}
						accessibilityRole="header"
					>
						{title}
					</Text>
					<PressableScale
						onPress={onClose}
						style={styles.close}
						accessibilityRole="button"
						accessibilityLabel="Close"
					>
						<Text style={styles.closeText}>Close</Text>
					</PressableScale>
				</View>
				<ScrollView
					contentContainerStyle={[
						styles.content,
						{ paddingBottom: insets.bottom + space[8] },
					]}
					keyboardShouldPersistTaps="handled"
				>
					{children}
				</ScrollView>
			</KeyboardAvoidingView>
		</Modal>
	);
}

const styles = StyleSheet.create({
	screen: { flex: 1, backgroundColor: color.bg },
	bar: {
		flexDirection: "row",
		alignItems: "center",
		paddingLeft: space[4],
		paddingRight: space[2],
		paddingBottom: space[1],
		backgroundColor: color.bg2,
		borderBottomWidth: StyleSheet.hairlineWidth,
		borderBottomColor: color.line,
	},
	title: { flex: 1, fontSize: 18, lineHeight: 24 },
	close: {
		minHeight: MIN_TOUCH,
		paddingHorizontal: space[3],
		justifyContent: "center",
	},
	closeText: { ...text.bodyStrong, color: color.accent },
	content: { padding: space[4], gap: space[5] },
});
