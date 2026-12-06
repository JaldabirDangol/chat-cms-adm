export type NavItem = {
	to: "/" | "/about" | "/rules" | "/chat";
	label: string;
};

export const navItems: NavItem[] = [
	{ to: "/", label: "Home" },
	{ to: "/about", label: "About" },
	{ to: "/rules", label: "Rules & Games" },
	{ to: "/chat", label: "Chat" },
];

/** Two-digit index used in mono labels: 1 → "01". */
export function pad(n: number): string {
	return String(n).padStart(2, "0");
}
