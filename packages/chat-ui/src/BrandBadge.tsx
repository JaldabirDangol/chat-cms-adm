/**
 * The round Lucy's Queen Zone badge (the owner's logo, cut to its circle).
 * Files live in each app's `public/brand/` (source: docs/brand/logo-original.png).
 * Decorative by default: pass `alt` only where the badge is the only label.
 */
export function BrandBadge({
	className = "size-10",
	alt = "",
	large = false,
	priority = false,
}: {
	className?: string;
	alt?: string;
	/** Use the hero-sized file (360/720 px) instead of the 128 px one. */
	large?: boolean;
	priority?: boolean;
}) {
	return (
		<img
			src={large ? "/brand/badge-360.webp" : "/brand/badge-128.webp"}
			srcSet={
				large
					? "/brand/badge-360.webp 360w, /brand/badge-720.webp 720w"
					: undefined
			}
			sizes={large ? "(min-width: 1024px) 420px, 70vw" : undefined}
			width={large ? 360 : 128}
			height={large ? 360 : 128}
			alt={alt}
			loading={priority ? "eager" : "lazy"}
			fetchPriority={priority ? "high" : undefined}
			decoding="async"
			draggable={false}
			className={`block shrink-0 rounded-full select-none ${className}`}
		/>
	);
}
