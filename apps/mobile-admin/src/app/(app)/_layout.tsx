/**
 * Signed-in area: one socket + outbox for everything (InboxProvider), the tabs, and the
 * screens pushed over them: a conversation, the customer panel (native sheet with
 * medium and large detents, plan §8.3b), live wins, settings and devices.
 */
import { color } from "@lqz/mobile-kit/theme";
import { Stack } from "expo-router";
import { useUser } from "../../auth/SessionProvider";
import { InboxProvider } from "../../inbox/InboxProvider";

export default function SignedInLayout() {
	const user = useUser();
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
				<Stack.Screen name="live-wins" />
				<Stack.Screen name="settings" />
				<Stack.Screen name="devices" />
			</Stack>
		</InboxProvider>
	);
}
