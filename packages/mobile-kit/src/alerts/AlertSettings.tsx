/**
 * Sound and notification switches. The notifications switch shows what really happens: it
 * is on only when it's wanted here and the phone allows it. Turning it on asks the phone,
 * or opens the phone's settings once the phone no longer lets the app ask.
 */
import { useSyncExternalStore } from "react";
import { Linking, StyleSheet, Switch, Text, View } from "react-native";
import { useHaptics } from "../provider";
import { color, MIN_TOUCH, space, text } from "../theme";
import { Button } from "../ui";
import type { MessageAlerts } from "./native";

export function AlertSettings({
	alerts,
	soundHint,
	what,
}: {
	alerts: MessageAlerts;
	soundHint: string;
	/** What is announced: "replies", "customer messages". */
	what: string;
}) {
	const { sound, notifications, permission, push } = useSyncExternalStore(
		alerts.subscribe,
		alerts.getState,
		alerts.getState,
	);
	const haptics = useHaptics();
	const blocked = permission === "blocked";

	const toggleNotifications = (on: boolean) => {
		haptics.play("select");
		alerts.setNotifications(on);
		if (on && permission === "askable") void alerts.requestPermission();
	};

	return (
		<View style={styles.list}>
			<Row
				label="Sound"
				hint={soundHint}
				value={sound}
				onChange={(on) => {
					haptics.play("select");
					alerts.setSound(on);
				}}
			/>
			<Row
				label="Notifications"
				hint={
					blocked
						? "Turned off in your phone’s settings"
						: push
							? `Show ${what}, also when the app is closed`
							: `Show ${what} while the app is running in the background`
				}
				value={notifications && permission === "granted"}
				disabled={blocked}
				onChange={toggleNotifications}
			/>
			{blocked ? (
				<Button
					label="Open phone settings"
					variant="secondary"
					onPress={() => void Linking.openSettings()}
				/>
			) : null}
		</View>
	);
}

function Row({
	label,
	hint,
	value,
	disabled,
	onChange,
}: {
	label: string;
	hint: string;
	value: boolean;
	disabled?: boolean;
	onChange: (on: boolean) => void;
}) {
	return (
		<View style={styles.row}>
			<View style={styles.words}>
				<Text style={text.body}>{label}</Text>
				<Text style={styles.hint}>{hint}</Text>
			</View>
			<Switch
				value={value}
				disabled={disabled}
				onValueChange={onChange}
				trackColor={{ false: color.surface2, true: color.accent }}
				thumbColor={color.ink}
				accessibilityLabel={label}
				accessibilityHint={hint}
			/>
		</View>
	);
}

const styles = StyleSheet.create({
	list: { gap: space[2] },
	row: {
		flexDirection: "row",
		alignItems: "center",
		gap: space[3],
		minHeight: MIN_TOUCH,
	},
	words: { flex: 1, minWidth: 0 },
	hint: { ...text.caption, color: color.ink2 },
});
