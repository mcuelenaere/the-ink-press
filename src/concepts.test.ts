import { expect, test } from "bun:test";
import { closestAspectRatio } from "./ai";
import {
	ART_CONCEPTS,
	type HistoryEntry,
	parseConcepts,
	pickConcept,
	plotSection,
} from "./concepts";
import { trimFlatBorder } from "./inkposter";
import { MICRO_SEASONS, microSeasonFor } from "./microseasons";
import { createTarget, wallSize } from "./targets";

test("every day of the year maps to one of 72 micro-seasons, in order", () => {
	expect(MICRO_SEASONS).toHaveLength(72);
	const seen: string[] = [];
	for (let day = 0; day < 366; day++) {
		const { season } = microSeasonFor(new Date(2028, 0, 1 + day)); // leap year
		if (seen.at(-1) !== season.english) seen.push(season.english);
	}
	expect(seen).toEqual(MICRO_SEASONS.map((s) => s.english));
	expect(microSeasonFor(new Date(2027, 1, 4)).season.english).toBe(
		"East wind melts the ice",
	);
	expect(microSeasonFor(new Date(2027, 11, 31)).next.english).toBe(
		"Wheat sprouts under snow",
	);
});

test("aspect ratio follows the wall size", () => {
	const bloomin8 = wallSize({ width: 2160, height: 3060 }, 90);
	expect(bloomin8).toEqual({ width: 3060, height: 2160 });
	expect(closestAspectRatio(bloomin8)).toBe("3:2");
	expect(closestAspectRatio({ width: 2160, height: 3060 })).toBe("2:3");
	expect(closestAspectRatio({ width: 2560, height: 1440 })).toBe("16:9");
	expect(closestAspectRatio({ width: 1200, height: 1600 })).toBe("3:4");
});

test("concept picking never repeats the last concept from the list", () => {
	const concepts = parseConcepts("art");
	expect(concepts).toEqual([...ART_CONCEPTS]);
	const history: HistoryEntry[] = [
		{ at: "", concept: "movie", title: "" },
		{ at: "", concept: "news", title: "" }, // other lists don't count
	];
	for (let i = 0; i < 50; i++) {
		expect(pickConcept(concepts, history, () => i / 50)).not.toBe("movie");
	}
	expect(pickConcept(["movie"], history)).toBe("movie");
	expect(() => parseConcepts("movie,nope")).toThrow("Unknown concept");
});

test("unknown target names fail with the valid list", () => {
	expect(() => createTarget("nope", false)).toThrow("inkposter, bloomin8");
});

test("flat white bands drawn around an image are trimmed, painted sky is not", () => {
	const [w, h] = [40, 30];
	const px = new Uint8Array(w * h * 4).fill(255);
	for (let y = 3; y < h - 2; y++) {
		for (let x = 0; x < w; x++) {
			px.fill((x * 37 + y * 11) % 256, (y * w + x) * 4, (y * w + x) * 4 + 3);
		}
	}
	expect(trimFlatBorder(px, w, h)).toEqual({
		x: 0,
		y: 3,
		width: w,
		height: h - 5,
	});
	const noisy = px.map((v, i) => (i % 4 === 3 ? 255 : v - (i % 40)));
	expect(trimFlatBorder(noisy, w, h)).toEqual({
		x: 0,
		y: 0,
		width: w,
		height: h,
	});
});

test("border trim also handles RGB buffers", () => {
	const [w, h] = [20, 20];
	const px = new Uint8Array(w * h * 3).fill(255);
	for (let i = 0; i < w * 3 * (h - 4); i++) px[w * 3 * 2 + i] = (i * 7) % 256;
	expect(trimFlatBorder(px, w, h)).toEqual({
		x: 0,
		y: 2,
		width: w,
		height: h - 4,
	});
});

test("plot extraction keeps the level-2 Plot section with its subsections", () => {
	const extract = [
		"Casablanca is a 1942 film.",
		"",
		"== Plot ==",
		"Rick runs a nightclub.",
		"=== Ending ===",
		"Rick and Renault walk into the fog.",
		"",
		"== Cast ==",
		"Humphrey Bogart as Rick",
	].join("\n");
	expect(plotSection(extract)).toBe(
		"Rick runs a nightclub.\n=== Ending ===\nRick and Renault walk into the fog.",
	);
	expect(plotSection("== Synopsis ==\nA farm year.")).toBe("A farm year.");
	expect(plotSection("== Cast ==\nNobody")).toBeUndefined();
});
