/**
 * Loads the static font faces named in `tokens.ts` (expo-font). Deep imports keep the
 * bundle to these five files instead of every weight of both families.
 */
import { BricolageGrotesque_700Bold } from "@expo-google-fonts/bricolage-grotesque/700Bold";
import { BricolageGrotesque_800ExtraBold } from "@expo-google-fonts/bricolage-grotesque/800ExtraBold";
import { Inter_400Regular } from "@expo-google-fonts/inter/400Regular";
import { Inter_500Medium } from "@expo-google-fonts/inter/500Medium";
import { Inter_600SemiBold } from "@expo-google-fonts/inter/600SemiBold";
import { useFonts } from "expo-font";
import type { FontFace } from "./tokens";

export const fontFiles: Record<FontFace, number> = {
	"BricolageGrotesque-Bold": BricolageGrotesque_700Bold,
	"BricolageGrotesque-ExtraBold": BricolageGrotesque_800ExtraBold,
	"Inter-Regular": Inter_400Regular,
	"Inter-Medium": Inter_500Medium,
	"Inter-SemiBold": Inter_600SemiBold,
};

/**
 * `[loaded, error]`. Render nothing (keep the splash) until `loaded || error`; on error
 * the text falls back to the system font, which is better than no app.
 */
export function useKitFonts(): [boolean, Error | null] {
	return useFonts(fontFiles);
}
