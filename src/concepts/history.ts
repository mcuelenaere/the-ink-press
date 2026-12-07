import fs from "node:fs";
import { logStatus } from "../utils";
import type { ConceptId, PieceContext } from "./types";

export type HistoryEntry = { at: string; concept: ConceptId; title: string };

export const MAX_HISTORY = 300;

function historyFile() {
	return process.env.ART_HISTORY_FILE ?? ".art-history.json";
}

export function loadHistory(): HistoryEntry[] {
	try {
		const data: unknown = JSON.parse(fs.readFileSync(historyFile(), "utf8"));
		return Array.isArray(data) ? (data as HistoryEntry[]) : [];
	} catch {
		return []; // First run, or unreadable: start fresh.
	}
}

export function saveHistory(history: HistoryEntry[], entry: HistoryEntry) {
	const next = [...history, entry].slice(-MAX_HISTORY);
	try {
		fs.writeFileSync(historyFile(), `${JSON.stringify(next, null, 2)}\n`);
	} catch (err) {
		logStatus(`warning: could not write ${historyFile()}: ${err}`);
	}
}

export function recentTitles(ctx: PieceContext, concept: ConceptId, max = 40) {
	return ctx.history
		.filter((e) => e.concept === concept)
		.slice(-max)
		.map((e) => e.title);
}
