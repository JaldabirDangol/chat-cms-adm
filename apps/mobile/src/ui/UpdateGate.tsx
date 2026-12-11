/**
 * Forced update (docs/phases/09-mobile-plan.md §5.3): when `/api/app/config` says this
 * version is older than the oldest one still accepted (the owner sets it in Mino), the app
 * shows only this screen, with a button to the new APK when Mino has one.
 * If the check can't run (offline, older API), the app works as usual.
 */
import { color, space, text } from "@lqz/mobile-kit/theme";
import { Button } from "@lqz/mobile-kit/ui";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getAppConfig } from "../auth/api";
import { APP_VERSION } from "../config";
import { customerDownloadUrl, requiredCustomerVersion } from "../lib/update";

export function UpdateGate({ children }: { children: ReactNode }) {
	const config = useQuery({
		queryKey: ["app", "config"],
		queryFn: ({ signal }) => getAppConfig(signal),
		staleTime: 5 * 60_000,
		retry: false,
	});
	const min = requiredCustomerVersion(APP_VERSION, config.data);
	if (!min) return children;
	return (
		<UpdateRequired
			minVersion={min}
			downloadUrl={customerDownloadUrl(config.data)}
			checking={config.isFetching}
			onCheck={() => void config.refetch()}
		/>
	);
}

function UpdateRequired({
	minVersion,
	downloadUrl,
	checking,
	onCheck,
}: {
	minVersion: string;
	downloadUrl: string | null;
	checking: boolean;
	onCheck: () => void;
}) {
	const insets = useSafeAreaInsets();
	return (
		<View
			style={[
				styles.screen,
				{
					paddingTop: insets.top + space[8],
					paddingBottom: insets.bottom + space[6],
				},
			]}
		>
			<View style={styles.body}>
				<Text style={text.display} accessibilityRole="header">
					Update required
				</Text>
				<Text style={styles.text}>
					This version of the app ({APP_VERSION}) is no longer supported.
					Install version {minVersion} or newer to keep chatting.
				</Text>
			</View>
			<View style={styles.actions}>
				{downloadUrl ? (
					<Button
						label="Download update"
						onPress={() => void Linking.openURL(downloadUrl)}
					/>
				) : null}
				<Button
					label="Check again"
					variant="secondary"
					busy={checking}
					onPress={onCheck}
				/>
			</View>
		</View>
	);
}

const styles = StyleSheet.create({
	screen: {
		flex: 1,
		backgroundColor: color.bg,
		paddingHorizontal: space[6],
		justifyContent: "space-between",
	},
	body: { gap: space[4] },
	actions: { gap: space[3] },
	text: { ...text.body, color: color.ink2 },
});
