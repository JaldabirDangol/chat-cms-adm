/**
 * @lqz/mobile-kit: React Native code shared by the customer app and the team app
 * (docs/phases/09-mobile-plan.md §3). Subpaths: ./theme, ./motion, ./haptics,
 * ./platform, ./chat, ./dev (sample data for preview screens), ./metro (Node only).
 */
export * from "./chat";
export * from "./haptics";
export * from "./motion";
export * from "./platform";
export { KitProvider, useHaptics, useMotionProfile } from "./provider";
export * from "./theme";
export * from "./ui";
