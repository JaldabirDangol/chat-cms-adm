/**
 * Root of the team app: gestures, fonts, React Query, the session, the kit (team motion
 * profile + haptics), the forced-update check (`minVersion.team`), then signed-out
 * (email + password) or signed-in screens behind the app lock
 * (docs/phases/09-mobile-plan.md §7b, §5.7).
 */
import { createDeviceHaptics, KitProvider, useKitFonts } from "@lqz/mobile-kit";
import { color } from "@lqz/mobile-kit/theme";
import { QueryClientProvider } from "@tanstack/react-query";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useState } from "react";
import { View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { SessionProvider, useSession } from "../auth/SessionProvider";
import { AppLock } from "../lock/AppLock";
import { createAppQueryClient } from "../queryClient";
import { UpdateGate } from "../ui/UpdateGate";

export default function RootLayout() {
	const [fontsLoaded, fontError] = useKitFonts();
	const [queryClient] = useState(createAppQueryClient);
	const [haptics] = useState(() => createDeviceHaptics());
	return (
		<GestureHandlerRootView style={{ flex: 1, backgroundColor: color.bg }}>
			<SafeAreaProvider style={{ backgroundColor: color.bg }}>
				<QueryClientProvider client={queryClient}>
					<SessionProvider>
						<KitProvider profile="team" haptics={haptics}>
							{fontsLoaded || fontError ? <App /> : <Blank />}
							<StatusBar style="light" />
						</KitProvider>
					</SessionProvider>
				</QueryClientProvider>
			</SafeAreaProvider>
		</GestureHandlerRootView>
	);
}

function Blank() {
	return <View style={{ flex: 1, backgroundColor: color.bg }} />;
}

function App() {
	const { state } = useSession();
	if (state.status === "loading") return <Blank />;
	const signedIn = state.status === "signedIn";
	const stack = (
		<Stack
			screenOptions={{
				headerShown: false,
				contentStyle: { backgroundColor: color.bg },
				animation: "fade",
			}}
		>
			<Stack.Protected guard={signedIn}>
				<Stack.Screen name="(app)" />
			</Stack.Protected>
			<Stack.Protected guard={!signedIn}>
				<Stack.Screen name="sign-in" />
			</Stack.Protected>
		</Stack>
	);
	return (
		<UpdateGate>
			{signedIn ? (
				<AppLock key={state.user.id} startLocked={state.restored}>
					{stack}
				</AppLock>
			) : (
				stack
			)}
		</UpdateGate>
	);
}
