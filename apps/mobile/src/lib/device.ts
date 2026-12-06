/**
 * What the app tells the API about the phone: the `X-Client` header parts and the device
 * name shown in "signed-in devices" (sessions.device_name). Pure; the app passes
 * React Native's `Platform` values in.
 */

/** "Oppo CPH2487" on Android (Brand + Model), "iPhone"/"iPad" on iOS, else the OS name. */
export function deviceName(
	os: string,
	constants: { Brand?: unknown; Model?: unknown; interfaceIdiom?: unknown },
): string {
	const clean = (v: unknown) =>
		typeof v === "string" ? v.replace(/[^\p{L}\p{N} ._()-]/gu, "").trim() : "";
	if (os === "android") {
		const brand = clean(constants.Brand);
		const model = clean(constants.Model);
		const cap = brand ? brand.charAt(0).toUpperCase() + brand.slice(1) : "";
		const name = model.toLowerCase().startsWith(brand.toLowerCase())
			? model
			: `${cap} ${model}`.trim();
		return (name || "Android phone").slice(0, 100);
	}
	if (os === "ios")
		return constants.interfaceIdiom === "pad" ? "iPad" : "iPhone";
	return os || "Unknown device";
}
