/**
 * Signed-in area: one socket + outbox for everything (InboxProvider), the tabs, and the
 * screens pushed over them: a conversation, the customer panel (native sheet with
 * medium and large detents, plan §8.3b), quiet players, live wins, settings, devices and the
 * hidden vault (docs/api/vault-v1.md).
 */
import { useAlertTap } from "@lqz/mobile-kit/alerts";
import { color } from "@lqz/mobile-kit/theme";
import { Stack, useRouter } from "expo-router";
import { useUser } from "../../auth/SessionProvider";
import { InboxProvider } from "../../inbox/InboxProvider";
import { getOpenConversation } from "../../inbox/inboxCache";

export default function SignedInLayout() {
	const user = useUser();
	const router = useRouter();
	// A tapped notification opens its conversation (behind the app lock, if locked).
	useAlertTap((id) => {
		if (getOpenConversation() === id) return;
		router.push({ pathname: "/c/[id]", params: { id } });
	});
	return (
		<InboxProvider user={user}>
			<Stack
				screenOptions={{
					headerShown: false,
					contentStyle: { backgroundColor: color.bg },
					animation: "slide_from_right",
					animationDuration: 200,
				}}
			>
				<Stack.Screen name="(tabs)" options={{ animation: "fade" }} />
				<Stack.Screen name="c/[id]" />
				<Stack.Screen
					name="customer/[id]"
					options={{
						presentation: "formSheet",
						sheetAllowedDetents: [0.6, 1],
						sheetGrabberVisible: true,
						sheetCornerRadius: 24,
						contentStyle: { backgroundColor: color.bg2 },
					}}
				/>
				<Stack.Screen name="quiet" />
				<Stack.Screen name="live-wins" />
				<Stack.Screen name="settings" />
				<Stack.Screen name="devices" />
				<Stack.Screen name="vault" options={{ animation: "fade" }} />
			</Stack>
		</InboxProvider>
	);
}
