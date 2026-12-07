import { expect, test } from "bun:test";
import { ART_CONCEPTS, type HistoryEntry, parseConcepts, pickConcept } from ".";
import { MICRO_SEASONS, microSeasonFor } from "./microseason";
import { plotSection } from "./movie";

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
