/**
 * Signed-in navigation: native tabs (plan §7) — Chat (default), Gallery, Rules, Account.
 * Icons: Material Symbols on Android, SF Symbols on iOS (expo-symbols).
 */
import { useAlertTap } from "@lqz/mobile-kit/alerts";
import { color } from "@lqz/mobile-kit/theme";
import { useRouter } from "expo-router";
import { NativeTabs } from "expo-router/native-tabs";

export default function TabsLayout() {
	const router = useRouter();
	// Customers have one conversation: a tapped notification opens the Chat tab.
	useAlertTap(() => router.navigate("/"));
	return (
		<NativeTabs
			backgroundColor={color.bg2}
			tintColor={color.accent}
			iconColor={{ default: color.ink2, selected: color.bg }}
			indicatorColor={color.accent}
			rippleColor={color.surface2}
			labelVisibilityMode="labeled"
			labelStyle={{
				default: { color: color.ink2 },
				selected: { color: color.accent },
			}}
		>
			<NativeTabs.Trigger name="index">
				<NativeTabs.Trigger.Label>Chat</NativeTabs.Trigger.Label>
				<NativeTabs.Trigger.Icon
					md={{ default: "chat_bubble", selected: "chat_bubble" }}
					sf={{ default: "bubble.left", selected: "bubble.left.fill" }}
				/>
			</NativeTabs.Trigger>
			<NativeTabs.Trigger name="gallery">
				<NativeTabs.Trigger.Label>Gallery</NativeTabs.Trigger.Label>
				<NativeTabs.Trigger.Icon
					md="photo_library"
					sf={{
						default: "photo.on.rectangle",
						selected: "photo.fill.on.rectangle.fill",
					}}
				/>
			</NativeTabs.Trigger>
			<NativeTabs.Trigger name="rules">
				<NativeTabs.Trigger.Label>Rules</NativeTabs.Trigger.Label>
				<NativeTabs.Trigger.Icon
					md="menu_book"
					sf={{ default: "book", selected: "book.fill" }}
				/>
			</NativeTabs.Trigger>
			<NativeTabs.Trigger name="account">
				<NativeTabs.Trigger.Label>Account</NativeTabs.Trigger.Label>
				<NativeTabs.Trigger.Icon
					md="account_circle"
					sf={{
						default: "person.crop.circle",
						selected: "person.crop.circle.fill",
					}}
				/>
			</NativeTabs.Trigger>
		</NativeTabs>
	);
}
