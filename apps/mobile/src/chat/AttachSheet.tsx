import { color, MIN_TOUCH, radius, space, text } from "@lqz/mobile-kit/theme";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { AttachSource } from "./useAttachments";

const OPTIONS: { source: AttachSource; label: string; hint: string }[] = [
	{ source: "library", label: "Photos", hint: "Pick photos from your library" },
	{ source: "camera", label: "Camera", hint: "Take a photo" },
	{ source: "files", label: "File", hint: "PDF, text or zip, up to 10 MB" },
];

/** Bottom sheet: Photos · Camera · File (plan §8.3 "Attach sheet"). */
export function AttachSheet({
	open,
	onPick,
	onClose,
}: {
	open: boolean;
	onPick: (source: AttachSource) => void;
	onClose: () => void;
}) {
	const insets = useSafeAreaInsets();
	return (
		<Modal
			visible={open}
			transparent
			animationType="slide"
			statusBarTranslucent
			navigationBarTranslucent
			onRequestClose={onClose}
		>
			<View style={styles.backdrop}>
				<Pressable
					style={StyleSheet.absoluteFill}
					onPress={onClose}
					accessibilityRole="button"
					accessibilityLabel="Close"
				/>
				<View
					style={[styles.sheet, { paddingBottom: insets.bottom + space[3] }]}
					accessibilityViewIsModal
				>
					<View style={styles.handle} />
					<Text style={[text.label, styles.title]}>Attach</Text>
					{OPTIONS.map((o) => (
						<Pressable
							key={o.source}
							style={({ pressed }) => [
								styles.option,
								pressed && styles.pressed,
							]}
							onPress={() => {
								onClose();
								onPick(o.source);
							}}
							accessibilityRole="button"
							accessibilityLabel={o.label}
							accessibilityHint={o.hint}
						>
							<Text style={text.bodyStrong}>{o.label}</Text>
							<Text style={text.caption}>{o.hint}</Text>
						</Pressable>
					))}
				</View>
			</View>
		</Modal>
	);
}

const styles = StyleSheet.create({
	backdrop: {
		flex: 1,
		justifyContent: "flex-end",
		backgroundColor: "rgba(8, 5, 12, 0.6)",
	},
	sheet: {
		borderTopLeftRadius: radius["2xl"],
		borderTopRightRadius: radius["2xl"],
		backgroundColor: color.bg2,
		borderWidth: 1,
		borderColor: color.lineStrong,
		paddingHorizontal: space[3],
		paddingTop: space[2],
	},
	handle: {
		alignSelf: "center",
		width: 36,
		height: 4,
		borderRadius: 2,
		backgroundColor: color.lineStrong,
		marginBottom: space[3],
	},
	title: { paddingHorizontal: space[3], marginBottom: space[1] },
	option: {
		minHeight: MIN_TOUCH + 12,
		justifyContent: "center",
		paddingHorizontal: space[3],
		borderRadius: radius.lg,
		gap: 2,
	},
	pressed: { backgroundColor: color.surface },
});
