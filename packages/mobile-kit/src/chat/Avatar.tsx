import { Image, StyleSheet, Text, View } from "react-native";
import { color, text } from "../theme/tokens";
import { avatarSource } from "./attachments";

/**
 * Round avatar: the photo when there is one, otherwise the name's first letter. Uploaded
 * pictures (`/api/avatars/{id}`, profile-v1) load from the API with the bearer header.
 */
export function Avatar({
	name,
	uri,
	size = 32,
}: {
	name: string;
	uri?: string | null;
	size?: number;
}) {
	const box = { width: size, height: size, borderRadius: size / 2 };
	if (uri) {
		return (
			<Image
				source={avatarSource(uri)}
				style={[styles.base, box]}
				accessibilityIgnoresInvertColors
				accessible={false}
			/>
		);
	}
	const initial = name.trim().charAt(0).toUpperCase() || "?";
	return (
		<View style={[styles.base, styles.fallback, box]} accessible={false}>
			<Text
				style={[styles.initial, { fontSize: Math.round(size * 0.42) }]}
				allowFontScaling={false}
			>
				{initial}
			</Text>
		</View>
	);
}

const styles = StyleSheet.create({
	base: { backgroundColor: color.surface2, overflow: "hidden" },
	fallback: {
		alignItems: "center",
		justifyContent: "center",
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: color.lineStrong,
	},
	initial: { fontFamily: text.bodyStrong.fontFamily, color: color.ink },
});
