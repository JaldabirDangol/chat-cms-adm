import { createContext, type ReactNode, useContext } from "react";
import { type Haptics, silentHaptics } from "./haptics/events";
import type { MotionProfile } from "./motion/presets";

type Kit = { profile: MotionProfile; haptics: Haptics };

const KitContext = createContext<Kit>({
	profile: "customer",
	haptics: silentHaptics,
});

/**
 * Per-app settings for the kit's components: the motion profile ("team" is faster and
 * quieter, §8.3b) and the haptics to play. Without a provider: customer motion, no
 * haptics.
 */
export function KitProvider({
	profile = "customer",
	haptics = silentHaptics,
	children,
}: {
	profile?: MotionProfile;
	haptics?: Haptics;
	children: ReactNode;
}) {
	return (
		<KitContext.Provider value={{ profile, haptics }}>
			{children}
		</KitContext.Provider>
	);
}

export function useMotionProfile(): MotionProfile {
	return useContext(KitContext).profile;
}

export function useHaptics(): Haptics {
	return useContext(KitContext).haptics;
}
