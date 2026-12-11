import { expect, mock, test } from "bun:test";
import * as version from "../../../../packages/mobile-kit/src/platform/version";

// The kit's platform entry also loads React Native, which bun can't parse; the version
// rule itself is the kit's real, pure module.
mock.module("@lqz/mobile-kit/platform", () => version);
const { requiredCustomerVersion, customerDownloadUrl } = await import("./update");

const config = (customer: string, link?: string | null, team = "9.9.9") => ({
	minVersion: { customer, team },
	...(link === undefined ? {} : { download: { customer: link } }),
});

test("uses the customer minimum, not the team one", () => {
	expect(requiredCustomerVersion("1.0.0", config("1.0.0"))).toBeNull();
	expect(requiredCustomerVersion("1.0.0", config("1.2.0"))).toBe("1.2.0");
	expect(requiredCustomerVersion("1.2.1", config("1.2.0", null, "5.0.0"))).toBeNull();
});

test("no answer or a malformed one never blocks", () => {
	expect(requiredCustomerVersion("1.0.0", undefined)).toBeNull();
	expect(requiredCustomerVersion("1.0.0", config(""))).toBeNull();
	expect(requiredCustomerVersion("1.0.0", config("latest"))).toBeNull();
});

test("download link: http(s) only, absent from older APIs", () => {
	expect(customerDownloadUrl(config("1.0.0", "https://cdn.example/c.apk"))).toBe(
		"https://cdn.example/c.apk",
	);
	expect(customerDownloadUrl(config("1.0.0"))).toBeNull();
	expect(customerDownloadUrl(config("1.0.0", null))).toBeNull();
	expect(customerDownloadUrl(config("1.0.0", "javascript:alert(1)"))).toBeNull();
	expect(customerDownloadUrl(config("1.0.0", "not a url"))).toBeNull();
	expect(customerDownloadUrl(undefined)).toBeNull();
});
