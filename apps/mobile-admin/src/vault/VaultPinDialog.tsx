/**
 * The vault's PIN dialog (docs/api/vault-v1.md): unlock with the team's vault PIN, create
 * the first one (twice), or change it (current + new twice). On success the token is kept
 * in memory (vaultToken.ts) and `onUnlocked` runs.
 */
import { isApiError } from "@lqz/chat-core/api/client";
import {
	getVaultStatus,
	isVaultPin,
	isWrongVaultPin,
	setVaultPin,
	unlockVault,
	VAULT_LIMITS,
	type VaultUnlock,
} from "@lqz/chat-core/api/vault";
import { useHaptics } from "@lqz/mobile-kit";
import { color, MIN_TOUCH, radius, space, text } from "@lqz/mobile-kit/theme";
import { ConfirmDialog } from "@lqz/mobile-kit/ui";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { errorText } from "../lib/errors";
import { digitsOnly, newPinProblem, setVaultToken } from "./vaultToken";

export type PinMode = "open" | "change";

export function VaultPinDialog({
	open,
	mode,
	onUnlocked,
	onClose,
}: {
	open: boolean;
	/** "open": unlock, or create the first PIN; "change": a new PIN. */
	mode: PinMode;
	onUnlocked: () => void;
	onClose: () => void;
}) {
	const haptics = useHaptics();
	const status = useQuery({
		queryKey: ["vault-status"],
		queryFn: ({ signal }) => getVaultStatus(signal),
		enabled: open && mode === "open",
		gcTime: 0,
		staleTime: 0,
	});
	const [current, setCurrent] = useState("");
	const [pin, setPin] = useState("");
	const [again, setAgain] = useState("");
	const [touched, setTouched] = useState(false);

	useEffect(() => {
		if (!open) {
			setCurrent("");
			setPin("");
			setAgain("");
			setTouched(false);
		}
	}, [open]);

	const creating = mode === "open" && status.data?.pinSet === false;
	const choosing = creating || mode === "change";

	const submit = useMutation({
		mutationFn: (): Promise<VaultUnlock> =>
			choosing
				? setVaultPin(
						mode === "change" ? { pin, currentPin: current } : { pin },
					)
				: unlockVault(pin),
		onSuccess: (u) => {
			haptics.play("success");
			setVaultToken(u.token, u.expiresAt);
			onUnlocked();
		},
		onError: () => {
			haptics.play("error");
			setPin(choosing ? pin : "");
			if (mode === "change") setCurrent("");
		},
	});
	useEffect(() => {
		if (!open) submit.reset();
	}, [open, submit.reset]);

	const problem = choosing ? newPinProblem(pin, again) : null;
	const ready = choosing
		? problem === null && (mode !== "change" || isVaultPin(current))
		: isVaultPin(pin);

	const error = submit.isError
		? isWrongVaultPin(submit.error)
			? mode === "change"
				? "The current PIN is wrong."
				: "Wrong PIN."
			: isApiError(submit.error) && submit.error.status === 429
				? "Too many wrong PINs. Wait a few minutes, then try again."
				: errorText(submit.error)
		: status.isError
			? errorText(status.error)
			: touched && choosing && again.length >= pin.length && problem
				? problem
				: null;

	const title =
		mode === "change"
			? "Change the vault PIN"
			: creating
				? "Create a vault PIN"
				: "Enter the vault PIN";

	const go = () => {
		if (ready && !submit.isPending) submit.mutate();
	};

	return (
		<ConfirmDialog
			open={open}
			title={title}
			confirmLabel={choosing ? "Save PIN" : "Open"}
			danger={false}
			busy={submit.isPending}
			confirmDisabled={!ready || (mode === "open" && !status.data)}
			error={error}
			onConfirm={go}
			onCancel={onClose}
		>
			{mode === "open" && !status.data && !status.isError ? (
				<Text style={styles.muted}>Checking…</Text>
			) : (
				<>
					{choosing ? (
						<Text style={styles.muted}>
							{VAULT_LIMITS.pinMin} to {VAULT_LIMITS.pinMax} digits. The whole
							team uses this PIN, so share it only with people who should see
							these notes. It can’t be recovered if everyone forgets it.
						</Text>
					) : null}
					{mode === "change" ? (
						<PinInput
							label="Current PIN"
							value={current}
							onChange={setCurrent}
							autoFocus
						/>
					) : null}
					<PinInput
						label={choosing ? "New PIN" : "PIN"}
						value={pin}
						onChange={(v) => {
							setPin(v);
							if (submit.isError) submit.reset();
						}}
						autoFocus={mode !== "change"}
						onSubmit={choosing ? undefined : go}
					/>
					{choosing ? (
						<PinInput
							label="New PIN again"
							value={again}
							onChange={(v) => {
								setAgain(v);
								setTouched(true);
							}}
							onSubmit={go}
						/>
					) : null}
				</>
			)}
		</ConfirmDialog>
	);
}

function PinInput({
	label,
	value,
	onChange,
	autoFocus = false,
	onSubmit,
}: {
	label: string;
	value: string;
	onChange: (v: string) => void;
	autoFocus?: boolean;
	onSubmit?: () => void;
}) {
	return (
		<View style={styles.field}>
			<Text style={styles.label}>{label}</Text>
			<TextInput
				value={value}
				onChangeText={(v) => onChange(digitsOnly(v))}
				secureTextEntry
				keyboardType="number-pad"
				inputMode="numeric"
				autoComplete="off"
				textContentType="oneTimeCode"
				importantForAutofill="no"
				maxLength={VAULT_LIMITS.pinMax}
				autoFocus={autoFocus}
				onSubmitEditing={onSubmit}
				accessibilityLabel={label}
				placeholderTextColor={color.ink3}
				style={styles.input}
			/>
		</View>
	);
}

const styles = StyleSheet.create({
	muted: { ...text.body, fontSize: 14, color: color.ink2 },
	field: { gap: space[1] },
	label: { ...text.caption, fontSize: 12, lineHeight: 16 },
	input: {
		...text.body,
		minHeight: MIN_TOUCH,
		paddingHorizontal: space[3],
		borderRadius: radius.md,
		borderWidth: 1,
		borderColor: color.lineStrong,
		backgroundColor: color.surface,
		fontSize: 22,
		letterSpacing: 6,
	},
});
