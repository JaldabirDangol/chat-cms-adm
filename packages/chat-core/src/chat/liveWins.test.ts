import { expect, test } from "bun:test";
import { customerNamed } from "./liveWins";

const c = (id: string, name: string) => ({
	id,
	name,
	email: `${id}@x.test`,
	avatarUrl: null,
});

test("customerNamed links only an exact, unambiguous name", () => {
	const list = [c("1", "Maya Test"), c("2", "Sam"), c("3", "Sam")];
	expect(customerNamed(" Maya Test ", list)?.id).toBe("1");
	expect(customerNamed("Maya", list)).toBeNull();
	expect(customerNamed("M***a", list)).toBeNull();
	expect(customerNamed("Sam", list)).toBeNull();
	expect(customerNamed("", list)).toBeNull();
});
