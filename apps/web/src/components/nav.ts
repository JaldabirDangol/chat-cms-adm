export type NavItem = {
	to: "/" | "/about" | "/rules" | "/download" | "/chat";
	label: string;
};

export const navItems: NavItem[] = [
	{ to: "/", label: "Home" },
	{ to: "/about", label: "About" },
	{ to: "/rules", label: "Rules & Games" },
	// Always in the menu (owner, 2026-12-08); the page says so when no app is uploaded yet.
	{ to: "/download", label: "Download" },
	{ to: "/chat", label: "Chat" },
];

/** Two-digit index used in mono labels: 1 → "01". */
export function pad(n: number): string {
	return String(n).padStart(2, "0");
}
