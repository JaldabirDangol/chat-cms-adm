/**
 * Team app tabs (plan §7b): Inbox (default) · Dashboard · Gallery · More.
 * Icons: Material Symbols on Android, SF Symbols on iOS (expo-symbols).
 */
import { color } from "@lqz/mobile-kit/theme";
import { NativeTabs } from "expo-router/native-tabs";

export default function TabsLayout() {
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
				<NativeTabs.Trigger.Label>Inbox</NativeTabs.Trigger.Label>
				<NativeTabs.Trigger.Icon
					md="inbox"
					sf={{ default: "tray", selected: "tray.fill" }}
				/>
			</NativeTabs.Trigger>
			<NativeTabs.Trigger name="dashboard">
				<NativeTabs.Trigger.Label>Dashboard</NativeTabs.Trigger.Label>
				<NativeTabs.Trigger.Icon
					md="bar_chart"
					sf={{ default: "chart.bar", selected: "chart.bar.fill" }}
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
			<NativeTabs.Trigger name="more">
				<NativeTabs.Trigger.Label>More</NativeTabs.Trigger.Label>
				<NativeTabs.Trigger.Icon
					md="more_horiz"
					sf={{ default: "ellipsis.circle", selected: "ellipsis.circle.fill" }}
				/>
			</NativeTabs.Trigger>
		</NativeTabs>
	);
}
