import { color, MIN_TOUCH, radius, space, text } from "@lqz/mobile-kit/theme";
import {
	StyleSheet,
	Text,
	TextInput,
	type TextInputProps,
	View,
} from "react-native";

/** A labelled text field. */
export function Field({
	label,
	style,
	...input
}: TextInputProps & { label: string }) {
	return (
		<View style={styles.field}>
			<Text style={styles.label}>{label}</Text>
			<TextInput
				placeholderTextColor={color.ink3}
				accessibilityLabel={label}
				{...input}
				style={[styles.input, input.multiline && styles.multiline, style]}
			/>
		</View>
	);
}

const styles = StyleSheet.create({
	field: { gap: space[1] },
	label: { ...text.caption, fontSize: 12, lineHeight: 16 },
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
	multiline: { minHeight: 88, textAlignVertical: "top" },
});
