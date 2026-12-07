import { useEffect, useState } from "react";
import { Dimensions, Keyboard, Platform } from "react-native";

/**
 * How much of the bottom of the screen the keyboard covers (0 when closed), navigation
 * bar included. For places KeyboardAvoidingView can't measure (native sheets) and for
 * dropping the safe-area inset while the keyboard is open.
 */
export function useKeyboardHeight(): number {
	const [height, setHeight] = useState(0);
	useEffect(() => {
		const ios = Platform.OS === "ios";
		const show = Keyboard.addListener(
			ios ? "keyboardWillShow" : "keyboardDidShow",
			(e) =>
				setHeight(
					Math.max(
						0,
						Dimensions.get("screen").height - e.endCoordinates.screenY,
					),
				),
		);
		const hide = Keyboard.addListener(
			ios ? "keyboardWillHide" : "keyboardDidHide",
			() => setHeight(0),
		);
		return () => {
			show.remove();
			hide.remove();
		};
	}, []);
	return height;
}
