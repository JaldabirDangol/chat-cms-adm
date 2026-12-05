type IconProps = { className?: string };

const base = {
	fill: "none",
	stroke: "currentColor",
	strokeWidth: 1.75,
	strokeLinecap: "round" as const,
	strokeLinejoin: "round" as const,
	viewBox: "0 0 24 24",
};

export function SendIcon({ className = "size-5" }: IconProps) {
	return (
		<svg {...base} className={className} aria-hidden="true">
			<path d="M12 19V5M6 11l6-6 6 6" />
		</svg>
	);
}

export function BellIcon({ className = "size-5" }: IconProps) {
	return (
		<svg {...base} className={className} aria-hidden="true">
			<path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z" />
			<path d="M10 20.5a2 2 0 0 0 4 0" />
		</svg>
	);
}

export function BellOffIcon({ className = "size-5" }: IconProps) {
	return (
		<svg {...base} className={className} aria-hidden="true">
			<path d="M8.5 5.3A6 6 0 0 1 18 11v5l1.5 2H9M6 11v5l-1.5 2" />
			<path d="M10 20.5a2 2 0 0 0 4 0M4 4l16 16" />
		</svg>
	);
}

export function ArrowDownIcon({ className = "size-4" }: IconProps) {
	return (
		<svg {...base} className={className} aria-hidden="true">
			<path d="M12 5v14M6 13l6 6 6-6" />
		</svg>
	);
}

export function GoogleIcon({ className = "size-4" }: IconProps) {
	return (
		<svg viewBox="0 0 24 24" className={className} aria-hidden="true">
			<path
				fill="#4285F4"
				d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.2-2.1 3.5-5.1 3.5-8.7z"
			/>
			<path
				fill="#34A853"
				d="M12 24c3.2 0 6-1.1 7.9-2.9l-3.9-3c-1 .7-2.4 1.2-4 1.2-3.1 0-5.7-2.1-6.6-4.9h-4v3.1A12 12 0 0 0 12 24z"
			/>
			<path
				fill="#FBBC05"
				d="M5.4 14.4a7.2 7.2 0 0 1 0-4.7V6.6h-4a12 12 0 0 0 0 10.9z"
			/>
			<path
				fill="#EA4335"
				d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.4 6.6l4 3.1C6.3 6.9 8.9 4.8 12 4.8z"
			/>
		</svg>
	);
}
