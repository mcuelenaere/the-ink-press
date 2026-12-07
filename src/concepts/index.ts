// What gets painted: each concept turns today's context into one piece.

import { logStatus } from "../utils";
import type { HistoryEntry } from "./history";
import { masterpiecePiece } from "./masterpiece";
import { microSeasonPiece } from "./microseason";
import { moviePiece } from "./movie";
import { newsPiece } from "./news";
import { onThisDayPiece } from "./onthisday";
import {
	ART_CONCEPTS,
	CONCEPTS,
	type ConceptId,
	type Edition,
	type Piece,
	type PieceContext,
} from "./types";
import { weatherPiece } from "./weather";

export { type HistoryEntry, loadHistory, saveHistory } from "./history";
export * from "./types";

const PIECES: Record<ConceptId, (ctx: PieceContext) => Promise<Piece>> = {
	news: newsPiece,
	movie: moviePiece,
	weather: weatherPiece,
	microseason: microSeasonPiece,
	onthisday: onThisDayPiece,
	masterpiece: masterpiecePiece,
};

export function createPiece(
	concept: ConceptId,
	ctx: PieceContext,
): Promise<Piece> {
	return PIECES[concept](ctx);
}

/** Comma-separated concept names; "art" means all concepts except news. */
export function parseConcepts(value: string): ConceptId[] {
	const out = new Set<ConceptId>();
	for (const raw of value.split(",")) {
		const name = raw.trim();
		if (!name) continue;
		if (name === "art") {
			for (const c of ART_CONCEPTS) out.add(c);
		} else if ((CONCEPTS as readonly string[]).includes(name)) {
			out.add(name as ConceptId);
		} else {
			throw new Error(
				`Unknown concept "${name}". Valid concepts: ${CONCEPTS.join(", ")}, art`,
			);
		}
	}
	if (out.size === 0) throw new Error("--concept needs at least one concept");
	return [...out];
}

/** Drops concepts whose configuration is missing. */
export function availableConcepts(concepts: ConceptId[]): ConceptId[] {
	const hasLocation = Boolean(
		process.env.ART_LATITUDE && process.env.ART_LONGITUDE,
	);
	if (hasLocation || !concepts.includes("weather")) return concepts;
	const rest = concepts.filter((c) => c !== "weather");
	if (rest.length === 0) {
		throw new Error("The weather concept needs ART_LATITUDE and ART_LONGITUDE");
	}
	logStatus("Skipping weather concept: ART_LATITUDE/ART_LONGITUDE not set");
	return rest;
}

/** Random concept, never the same as the last one shown from this list. */
export function pickConcept(
	concepts: ConceptId[],
	history: HistoryEntry[],
	random = Math.random,
): ConceptId {
	const last = [...history]
		.reverse()
		.find((e) => concepts.includes(e.concept))?.concept;
	const pool =
		concepts.length > 1 ? concepts.filter((c) => c !== last) : concepts;
	return pool[Math.floor(random() * pool.length)] as ConceptId;
}

export function needsAi(concept: ConceptId) {
	return concept !== "masterpiece";
}

export function defaultEdition(now: Date): Edition {
	return now.getHours() < 14 ? "morning" : "evening";
}
