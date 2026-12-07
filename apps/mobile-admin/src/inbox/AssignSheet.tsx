/**
 * Who handles this conversation (the web inbox's AssigneePicker): me, another agent
 * (with an online dot), or nobody. A bottom sheet over the conversation.
 */
import { isApiError } from "@lqz/chat-core/api/client";
import { Avatar } from "@lqz/mobile-kit/chat";
import { color, MIN_TOUCH, radius, space, text } from "@lqz/mobile-kit/theme";
import { useQuery } from "@tanstack/react-query";
import {
	ActivityIndicator,
	Modal,
	Pressable,
	ScrollView,
	StyleSheet,
	Text,
	View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useInbox } from "./InboxProvider";
import { agentsQuery } from "./inboxQueries";

export function AssignSheet({
	open,
	assigneeId,
	busy,
	onAssign,
	onClose,
}: {
	open: boolean;
	assigneeId: string | null;
	busy: boolean;
	onAssign: (agentId: string | null) => void;
	onClose: () => void;
}) {
	const { user } = useInbox();
	const insets = useSafeAreaInsets();
	const agents = useQuery({ ...agentsQuery(user.id), enabled: open });
	const others = (agents.data ?? []).filter((a) => a.id !== user.id);

	const option = (
		key: string,
		label: string,
		agentId: string | null,
		extra?: { avatar?: React.ReactNode; online?: boolean },
	) => {
		const current = agentId === assigneeId;
		return (
			<Pressable
				key={key}
				disabled={busy || current}
				onPress={() => onAssign(agentId)}
				style={({ pressed }) => [styles.option, pressed && styles.pressed]}
				accessibilityRole="button"
				accessibilityLabel={label}
				accessibilityState={{ selected: current, disabled: busy || current }}
			>
				{extra?.avatar}
				<Text style={[text.body, styles.grow]} numberOfLines={1}>
					{label}
				</Text>
				{extra?.online ? <View style={styles.dot} /> : null}
				{current ? <Text style={styles.current}>Current</Text> : null}
			</Pressable>
		);
	};

	return (
		<Modal
			visible={open}
			transparent
			animationType="slide"
			statusBarTranslucent
			navigationBarTranslucent
			onRequestClose={onClose}
		>
			<View style={styles.backdrop}>
				<Pressable
					style={StyleSheet.absoluteFill}
					onPress={onClose}
					accessibilityRole="button"
					accessibilityLabel="Close"
				/>
				<View
					style={[styles.sheet, { paddingBottom: insets.bottom + space[3] }]}
					accessibilityViewIsModal
				>
					<View style={styles.handle} />
					<View style={styles.titleRow}>
						<Text style={text.label}>Assign to</Text>
						{busy ? <ActivityIndicator color={color.ink2} /> : null}
					</View>
					<ScrollView style={styles.list}>
						{option("me", "Me", user.id, {
							avatar: (
								<Avatar name={user.name} uri={user.avatarUrl} size={28} />
							),
						})}
						{others.map((a) =>
							option(a.id, a.name, a.id, {
								avatar: <Avatar name={a.name} uri={a.avatarUrl} size={28} />,
								online: a.online,
							}),
						)}
						{agents.isError ? (
							<Text style={styles.error}>
								{isApiError(agents.error) && !agents.error.isUnavailable
									? agents.error.message
									: "Couldn’t load the team list."}
							</Text>
						) : null}
						{option("none", "Nobody (unassigned)", null)}
					</ScrollView>
				</View>
			</View>
		</Modal>
	);
}

const styles = StyleSheet.create({
	backdrop: {
		flex: 1,
		justifyContent: "flex-end",
		backgroundColor: "rgba(8, 5, 12, 0.6)",
	},
	sheet: {
		maxHeight: "70%",
		borderTopLeftRadius: radius["2xl"],
		borderTopRightRadius: radius["2xl"],
		backgroundColor: color.bg2,
		borderWidth: 1,
		borderColor: color.lineStrong,
		paddingHorizontal: space[3],
		paddingTop: space[2],
	},
	handle: {
		alignSelf: "center",
		width: 36,
		height: 4,
		borderRadius: 2,
		backgroundColor: color.lineStrong,
		marginBottom: space[3],
	},
	titleRow: {
		flexDirection: "row",
		justifyContent: "space-between",
		alignItems: "center",
		paddingHorizontal: space[3],
		marginBottom: space[1],
	},
	list: { flexGrow: 0 },
	option: {
		minHeight: MIN_TOUCH + 8,
		flexDirection: "row",
		alignItems: "center",
		gap: space[3],
		paddingHorizontal: space[3],
		borderRadius: radius.lg,
	},
	pressed: { backgroundColor: color.surface },
	grow: { flex: 1 },
	dot: {
		width: 8,
		height: 8,
		borderRadius: 4,
		backgroundColor: color.success,
	},
	current: { ...text.caption, color: color.accent },
	error: { ...text.body, color: color.error, padding: space[3] },
});
