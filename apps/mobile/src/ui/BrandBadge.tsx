import { Image } from "expo-image";

const badge = require("../../assets/brand/badge-360.webp");

/**
 * The round Lucy's Queen Zone badge (the owner's logo, the same file as the website's
 * `public/brand/badge-360.webp`). Decorative unless `label` is given.
 */
export function BrandBadge({
	size = 40,
	label,
}: {
	size?: number;
	label?: string;
}) {
	return (
		<Image
			source={badge}
			style={{ width: size, height: size, borderRadius: size / 2 }}
			accessible={Boolean(label)}
			accessibilityLabel={label}
			contentFit="cover"
		/>
	);
}
