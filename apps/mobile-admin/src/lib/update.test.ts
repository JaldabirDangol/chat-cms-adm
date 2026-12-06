import { expect, test } from "bun:test";
import { requiredTeamVersion } from "./update";

const config = (team: string, customer = "9.9.9") => ({
	minVersion: { customer, team },
});

test("uses the team minimum, not the customer one", () => {
	expect(requiredTeamVersion("1.0.0", config("1.0.0"))).toBeNull();
	expect(requiredTeamVersion("1.0.0", config("1.2.0"))).toBe("1.2.0");
	expect(requiredTeamVersion("1.2.1", config("1.2.0", "5.0.0"))).toBeNull();
});

test("no answer or a malformed one never blocks", () => {
	expect(requiredTeamVersion("1.0.0", undefined)).toBeNull();
	expect(requiredTeamVersion("1.0.0", config(""))).toBeNull();
	expect(requiredTeamVersion("1.0.0", config("latest"))).toBeNull();
});
