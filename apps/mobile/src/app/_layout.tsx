/**
 * Root: fonts, React Query, the session, the kit (motion profile + haptics), then the
 * forced-update check and the signed-in / signed-out stacks (docs/phases/09-mobile-plan.md
 * §7). Signed out there is a single sign-in screen; signed in, the four tabs.
 */
import { createDeviceHaptics, KitProvider, useKitFonts } from "@lqz/mobile-kit";
import { color } from "@lqz/mobile-kit/theme";
import { QueryClientProvider } from "@tanstack/react-query";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useState } from "react";
import { View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { SessionProvider, useSession } from "../auth/SessionProvider";
import { createAppQueryClient } from "../queryClient";
import { UpdateGate } from "../ui/UpdateGate";

export default function RootLayout() {
	const [fontsLoaded, fontError] = useKitFonts();
	const [queryClient] = useState(createAppQueryClient);
	const [haptics] = useState(() => createDeviceHaptics());
	return (
		<SafeAreaProvider style={{ backgroundColor: color.bg }}>
			<QueryClientProvider client={queryClient}>
				<SessionProvider>
					<KitProvider profile="customer" haptics={haptics}>
						{fontsLoaded || fontError ? <App /> : <Blank />}
						<StatusBar style="light" />
					</KitProvider>
				</SessionProvider>
			</QueryClientProvider>
		</SafeAreaProvider>
	);
}

function Blank() {
	return <View style={{ flex: 1, backgroundColor: color.bg }} />;
}

function App() {
	const { state } = useSession();
	if (state.status === "loading") return <Blank />;
	const signedIn = state.status === "signedIn";
	return (
		<UpdateGate>
			<Stack
				screenOptions={{
					headerShown: false,
					contentStyle: { backgroundColor: color.bg },
					animation: "fade",
				}}
			>
				<Stack.Protected guard={signedIn}>
					<Stack.Screen name="(tabs)" />
				</Stack.Protected>
				<Stack.Protected guard={!signedIn}>
					<Stack.Screen name="sign-in" />
				</Stack.Protected>
				<Stack.Protected guard={__DEV__}>
					<Stack.Screen
						name="dev-preview"
						options={{ animation: "slide_from_right" }}
					/>
				</Stack.Protected>
			</Stack>
		</UpdateGate>
	);
}
