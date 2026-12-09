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

/** Crown mark: three rising points on a base bar. Lime on dark. */
export function LogoMark({ className = "size-8" }: IconProps) {
	return (
		<svg viewBox="0 0 32 32" className={className} aria-hidden="true">
			<path d="M6 23V10l6 5 4-8 4 8 6-5v13z" fill="currentColor" />
			<rect x="6" y="25" width="20" height="2" fill="currentColor" />
		</svg>
	);
}

export function SmileIcon({ className = "size-5" }: IconProps) {
	return (
		<svg {...base} className={className} aria-hidden="true">
			<circle cx="12" cy="12" r="8.5" />
			<path d="M8.5 14a4.5 4.5 0 0 0 7 0" />
			<path d="M9.25 9.75h.01M14.75 9.75h.01" strokeWidth={2.4} />
		</svg>
	);
}

export function CheckIcon({ className = "size-3.5" }: IconProps) {
	return (
		<svg {...base} className={className} aria-hidden="true">
			<path d="M5 12.5l4.5 4.5L19 7.5" />
		</svg>
	);
}

/** Two ticks: "seen". */
export function CheckDoubleIcon({ className = "size-3.5" }: IconProps) {
	return (
		<svg {...base} className={className} aria-hidden="true">
			<path d="M2.5 12.5L7 17l9.5-9.5M12 16l1 1 9-9.5" />
		</svg>
	);
}

export function ChevronLeftIcon({ className = "size-5" }: IconProps) {
	return (
		<svg {...base} className={className} aria-hidden="true">
			<path d="M15 5l-7 7 7 7" />
		</svg>
	);
}

export function ChevronDownIcon({ className = "size-4" }: IconProps) {
	return (
		<svg {...base} className={className} aria-hidden="true">
			<path d="M6 9l6 6 6-6" />
		</svg>
	);
}

export function InboxIcon({ className = "size-5" }: IconProps) {
	return (
		<svg {...base} className={className} aria-hidden="true">
			<path d="M4 13.5V18a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4.5M4 13.5L6.5 5h11l2.5 8.5M4 13.5h4.5l1 2.5h5l1-2.5H20" />
		</svg>
	);
}

export function HomeIcon({ className = "size-5" }: IconProps) {
	return (
		<svg {...base} className={className} aria-hidden="true">
			<path d="M4 10.5L12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z" />
		</svg>
	);
}

export function InfoIcon({ className = "size-5" }: IconProps) {
	return (
		<svg {...base} className={className} aria-hidden="true">
			<circle cx="12" cy="12" r="8" />
			<path d="M12 11v5M12 8h.01" />
		</svg>
	);
}

/** A numbered list, for the Rules page. */
export function RulesIcon({ className = "size-5" }: IconProps) {
	return (
		<svg {...base} className={className} aria-hidden="true">
			<path d="M10 6h10M10 12h10M10 18h10M4 5.5h1.5V9M4 9h3M4 15.5c.4-.6 1-1 1.7-1 .8 0 1.3.5 1.3 1.2 0 1.2-3 1.8-3 3.3h3" />
		</svg>
	);
}

export function ImageIcon({ className = "size-5" }: IconProps) {
	return (
		<svg {...base} className={className} aria-hidden="true">
			<rect x="3.5" y="4.5" width="17" height="15" rx="2" />
			<circle cx="9" cy="10" r="1.75" />
			<path d="M20.5 15.5l-5-5-9 9" />
		</svg>
	);
}

export function PlusIcon({ className = "size-4" }: IconProps) {
	return (
		<svg {...base} className={className} aria-hidden="true">
			<path d="M12 5v14M5 12h14" />
		</svg>
	);
}

export function TrashIcon({ className = "size-4" }: IconProps) {
	return (
		<svg {...base} className={className} aria-hidden="true">
			<path d="M4.5 7h15M10 7V4.5h4V7M6.5 7l1 12.5h9l1-12.5M10 11v5M14 11v5" />
		</svg>
	);
}

export function PencilIcon({ className = "size-4" }: IconProps) {
	return (
		<svg {...base} className={className} aria-hidden="true">
			<path d="M15 5l4 4L8.5 19.5H4.5v-4z" />
		</svg>
	);
}

export function UploadIcon({ className = "size-4" }: IconProps) {
	return (
		<svg {...base} className={className} aria-hidden="true">
			<path d="M12 15V4M7.5 8.5L12 4l4.5 4.5M4.5 15v3.5a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5V15" />
		</svg>
	);
}

export function ChevronRightIcon({ className = "size-5" }: IconProps) {
	return (
		<svg {...base} className={className} aria-hidden="true">
			<path d="M9.5 5.5L16 12l-6.5 6.5" />
		</svg>
	);
}

export function ChartIcon({ className = "size-5" }: IconProps) {
	return (
		<svg {...base} className={className} aria-hidden="true">
			<path d="M4 20h16M7 16v-4M12 16V6M17 16v-7" />
		</svg>
	);
}

export function SearchIcon({ className = "size-4" }: IconProps) {
	return (
		<svg {...base} className={className} aria-hidden="true">
			<circle cx="11" cy="11" r="6.5" />
			<path d="M16 16l4 4" />
		</svg>
	);
}

export function XIcon({ className = "size-5" }: IconProps) {
	return (
		<svg {...base} className={className} aria-hidden="true">
			<path d="M6 6l12 12M18 6L6 18" />
		</svg>
	);
}

/** Customer details panel toggle. */
export function PanelRightIcon({ className = "size-5" }: IconProps) {
	return (
		<svg {...base} className={className} aria-hidden="true">
			<rect x="3.5" y="4.5" width="17" height="15" rx="2" />
			<path d="M14.5 4.5v15" />
		</svg>
	);
}

export function ChatBubbleIcon({ className = "size-5" }: IconProps) {
	return (
		<svg {...base} className={className} aria-hidden="true">
			<path d="M4.5 6.5a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H10l-4.5 3.5v-3.5h0a1 1 0 0 1-1-1z" />
		</svg>
	);
}

export function LogOutIcon({ className = "size-4" }: IconProps) {
	return (
		<svg {...base} className={className} aria-hidden="true">
			<path d="M14 4.5h3.5a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H14M10 16l-4-4 4-4M6 12h9" />
		</svg>
	);
}

export function UserPlusIcon({ className = "size-4" }: IconProps) {
	return (
		<svg {...base} className={className} aria-hidden="true">
			<circle cx="10" cy="8" r="3.5" />
			<path d="M3.5 19.5a6.5 6.5 0 0 1 13 0M18.5 8v5M16 10.5h5" />
		</svg>
	);
}

export function RotateIcon({ className = "size-4" }: IconProps) {
	return (
		<svg {...base} className={className} aria-hidden="true">
			<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3M4.5 4.5v3.7h3.7" />
		</svg>
	);
}

export function PaperclipIcon({ className = "size-5" }: IconProps) {
	return (
		<svg {...base} className={className} aria-hidden="true">
			<path d="M20 11.5l-7.8 7.8a5 5 0 0 1-7.1-7.1l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7l-8.5 8.5a1.7 1.7 0 0 1-2.4-2.4l7.8-7.8" />
		</svg>
	);
}

export function FileIcon({ className = "size-5" }: IconProps) {
	return (
		<svg {...base} className={className} aria-hidden="true">
			<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
			<path d="M14 3v5h5M9 13h6M9 17h4" />
		</svg>
	);
}

/** A phone: the Android apps (agent inbox → Download). */
export function PhoneIcon({ className = "size-5" }: IconProps) {
	return (
		<svg {...base} className={className} aria-hidden="true">
			<rect x="6.5" y="2.5" width="11" height="19" rx="2.5" />
			<path d="M10.5 18.5h3" />
		</svg>
	);
}

export function DownloadIcon({ className = "size-4" }: IconProps) {
	return (
		<svg {...base} className={className} aria-hidden="true">
			<path d="M12 4v11M7 10l5 5 5-5M5 20h14" />
		</svg>
	);
}

export function VolumeIcon({ className = "size-5" }: IconProps) {
	return (
		<svg {...base} className={className} aria-hidden="true">
			<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
			<path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />
		</svg>
	);
}

export function VolumeOffIcon({ className = "size-5" }: IconProps) {
	return (
		<svg {...base} className={className} aria-hidden="true">
			<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
			<path d="M16 10l4 4M20 10l-4 4" />
		</svg>
	);
}

export function NoteIcon({ className = "size-5" }: IconProps) {
	return (
		<svg {...base} className={className} aria-hidden="true">
			<path d="M5 4h14v11l-5 5H5z" />
			<path d="M14 20v-5h5M8.5 9h7M8.5 12.5h4" />
		</svg>
	);
}

export function LinkIcon({ className = "size-4" }: IconProps) {
	return (
		<svg {...base} className={className} aria-hidden="true">
			<path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1" />
			<path d="M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1" />
		</svg>
	);
}

/** Arrow up-right: the link opens elsewhere. */
export function ExternalIcon({ className = "size-3.5" }: IconProps) {
	return (
		<svg {...base} className={className} aria-hidden="true">
			<path d="M8 16 16 8M9 8h7v7" />
		</svg>
	);
}

/** Open eye: visible to everyone. */
export function EyeIcon({ className = "size-4" }: IconProps) {
	return (
		<svg {...base} className={className} aria-hidden="true">
			<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
			<circle cx="12" cy="12" r="2.75" />
		</svg>
	);
}

/** Padlock: limited to some people. */
export function LockIcon({ className = "size-4" }: IconProps) {
	return (
		<svg {...base} className={className} aria-hidden="true">
			<rect x="5" y="10.5" width="14" height="10" rx="2.5" />
			<path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" />
		</svg>
	);
}

/** Gear: settings. */
export function SettingsIcon({ className = "size-5" }: IconProps) {
	return (
		<svg {...base} className={className} aria-hidden="true">
			<circle cx="12" cy="12" r="3" />
			<path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
		</svg>
	);
}

/** Broadcast: the live wins banner. */
export function LiveIcon({ className = "size-5" }: IconProps) {
	return (
		<svg {...base} className={className} aria-hidden="true">
			<circle cx="12" cy="12" r="2" />
			<path d="M16.24 7.76a6 6 0 0 1 0 8.49" />
			<path d="M7.76 16.24a6 6 0 0 1 0-8.49" />
			<path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
			<path d="M4.93 19.07a10 10 0 0 1 0-14.14" />
		</svg>
	);
}

/** Moon: quiet players (haven't written in a while). */
export function MoonIcon({ className = "size-5" }: IconProps) {
	return (
		<svg {...base} className={className} aria-hidden="true">
			<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
		</svg>
	);
}

export function WalletIcon({ className = "size-5" }: IconProps) {
	return (
		<svg {...base} className={className} aria-hidden="true">
			<path d="M3 7a2 2 0 0 1 2-2h12v4" />
			<path d="M3 7v10a2 2 0 0 0 2 2h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1H5a2 2 0 0 1-2-2z" />
			<circle cx="16.5" cy="14" r="1" />
		</svg>
	);
}
