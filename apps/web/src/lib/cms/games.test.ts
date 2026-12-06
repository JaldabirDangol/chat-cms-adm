import { describe, expect, test } from "bun:test";
import { createGamesLoader, gamesQuery, toGames } from "./games";

const cfg = { url: "http://mino.test", site: "lqz", token: "mino_secret" };
const quiet = () => {};

function entry(id: number, name: string, image: ReturnType<typeof img> | null) {
	return { id, name, summary: null, position: id, image };
}
const img = (url: string, mime = "image/webp") => ({
	url,
	mime,
	width: 800,
	height: 800,
	alternativeText: "",
});

describe("toGames", () => {
	test("keeps order, needs a name and an http(s) image", () => {
		const games = toGames([
			entry(1, " Neon Reef ", img("http://m/1.webp")),
			entry(2, "No picture", null),
			entry(3, "Bad url", img("javascript:alert(1)")),
			entry(4, "Not an image", img("http://m/a.pdf", "application/pdf")),
			entry(5, "  ", img("http://m/5.webp")),
			entry(6, "Royal Ace", img("https://cdn/6.webp")),
		]);
		expect(games.map((g) => g.name)).toEqual(["Neon Reef", "Royal Ace"]);
		expect(games[0]?.image).toEqual({
			url: "http://m/1.webp",
			width: 800,
			height: 800,
			alt: "",
		});
	});
});

describe("createGamesLoader", () => {
	test("requests games with their image, sorted by position", async () => {
		const urls: string[] = [];
		const impl = (async (url: string) => {
			urls.push(url);
			return Response.json({ data: [entry(1, "A", img("http://m/1.webp"))] });
		}) as unknown as typeof fetch;
		const r = await createGamesLoader(() => cfg, impl, quiet)();
		expect(r.status === "ok" && r.games.length).toBe(1);
		expect(urls[0]).toBe(`http://mino.test/api/lqz/${gamesQuery}`);
	});

	test("Mino down → last good, or unavailable before any success", async () => {
		let down = true;
		const impl = (async () => {
			if (down) throw new Error("ECONNREFUSED");
			return Response.json({ data: [entry(1, "A", img("http://m/1.webp"))] });
		}) as unknown as typeof fetch;
		const load = createGamesLoader(() => cfg, impl, quiet);
		expect(await load()).toEqual({ status: "unavailable" });
		down = false;
		const good = await load();
		down = true;
		expect(await load()).toEqual(good);
	});
});
