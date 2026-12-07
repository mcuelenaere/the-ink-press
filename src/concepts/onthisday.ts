import { getJson } from "../utils";
import { artPiece } from "./art";
import type { Piece, PieceContext } from "./types";

type OnThisDay = { selected: { year: number; text: string }[] };

async function onThisDayLines(ctx: PieceContext): Promise<string[]> {
	const mm = String(ctx.now.getMonth() + 1).padStart(2, "0");
	const dd = String(ctx.now.getDate()).padStart(2, "0");
	const data = await getJson<OnThisDay>(
		`https://en.wikipedia.org/api/rest_v1/feed/onthisday/selected/${mm}/${dd}`,
	);
	const monthDay = new Intl.DateTimeFormat("en-US", {
		month: "long",
		day: "numeric",
	}).format(ctx.now);
	return [
		`Concept: something that happened on this day (${monthDay}) in history.`,
		`Pick the most paintable event from this list that is not grim (skip wars, disasters, deaths, crimes and contested politics):`,
		...data.selected.slice(0, 25).map((e) => `- ${e.year}: ${e.text}`),
		`Paint it in the style of a notable artist from the event's own era and region (for recent events, a fitting modern artist).`,
		`Title format: "<event in a few words> (<year>)". Caption format: "${monthDay}, <year> · <event in a few words>, after <artist>".`,
	];
}

export async function onThisDayPiece(ctx: PieceContext): Promise<Piece> {
	return artPiece(ctx, await onThisDayLines(ctx));
}
