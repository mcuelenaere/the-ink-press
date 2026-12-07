import { ResizeFit, Transformer } from "@napi-rs/image";
import { getJson, logStatus } from "../utils";
import { MAX_HISTORY, recentTitles } from "./history";
import type { Piece, PieceContext } from "./types";

type MetObject = {
	objectID: number;
	isPublicDomain: boolean;
	primaryImage: string;
	primaryImageSmall: string;
	objectName: string;
	title: string;
	artistDisplayName: string;
	objectDate: string;
	objectURL: string;
};

const MET_API = "https://collectionapi.metmuseum.org/public/collection";

/**
 * Mean luminance (0-1) below which a painting turns to mud on e-ink. Calibration
 * knob: 0.3 keeps about a third of the Met highlights (most old masters are 0.1-0.25).
 */
const MIN_BRIGHTNESS = 0.3;

/** Mean luminance (0-1) and whether the image is wider than tall. */
async function imageStats(url: string) {
	const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
	if (!res.ok) throw new Error(`GET ${url} failed: HTTP ${res.status}`);
	const bytes = new Uint8Array(await res.arrayBuffer());
	const { width = 0, height = 0 } = await new Transformer(bytes).metadata();
	const px = await new Transformer(bytes)
		.resize(32, 32, null, ResizeFit.Fill)
		.rawPixels();
	const ch = px.length / (32 * 32); // 3 (RGB) or 4 (RGBA)
	let sum = 0;
	for (let i = 0; i < px.length; i += ch) {
		sum += 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
	}
	return { light: sum / (32 * 32) / 255, landscape: width > height };
}

const metTitle = (o: MetObject) =>
	`${o.title}, ${o.artistDisplayName || "unknown artist"}${o.objectDate ? ` (${o.objectDate})` : ""}`;

/** A real public-domain painting from the Met's painting highlights (all departments). */
export async function masterpiecePiece(ctx: PieceContext): Promise<Piece> {
	const { objectIDs } = await getJson<{ objectIDs: number[] }>(
		`${MET_API}/v1.1/search?hasImages=true&isHighlight=true&medium=Paintings&q=*&limit=500`,
	);
	const shown = new Set(recentTitles(ctx, "masterpiece", MAX_HISTORY));

	// Try up to 40 in random order: ~1 in 6 is light enough and the right shape, and
	// the Met's bot protection blocks a client after ~150 quick requests. Once every
	// eligible one has been shown, repeat one rather than fail.
	const ids = objectIDs
		.map((id) => ({ id, r: Math.random() }))
		.sort((a, b) => a.r - b.r)
		.slice(0, 40);
	let chosen: MetObject | undefined;
	let repeat: MetObject | undefined;
	for (const { id } of ids) {
		const o = await getJson<MetObject>(`${MET_API}/v1/objects/${id}`);
		// medium=Paintings also matches painted objects (a ritual crown); keep pictures.
		const isPicture = /painting|scroll|screen|thangka|album/i.test(
			o.objectName,
		);
		if (!o.isPublicDomain || !o.primaryImage || !isPicture) continue;
		if (shown.has(metTitle(o))) {
			repeat ??= o; // passed the checks below when it was shown
			continue;
		}
		const { light, landscape } = await imageStats(
			o.primaryImageSmall || o.primaryImage,
		);
		if (ctx.size && landscape !== ctx.size.width > ctx.size.height) continue;
		if (light < MIN_BRIGHTNESS) {
			logStatus(
				`Masterpiece: skipping ${metTitle(o)}, too dark (${light.toFixed(2)})`,
			);
			continue;
		}
		chosen = o;
		break;
	}
	const o = chosen ?? repeat;
	if (!o) {
		throw new Error(
			"No Met painting highlight is light enough and the right shape; lower MIN_BRIGHTNESS",
		);
	}
	if (!chosen) logStatus(`Masterpiece: all shown, repeating ${metTitle(o)}`);
	const title = metTitle(o);

	logStatus(`Masterpiece: downloading ${o.primaryImage}`);
	const res = await fetch(o.primaryImage, {
		signal: AbortSignal.timeout(120_000),
	});
	const mediaType = res.headers.get("content-type") ?? "";
	if (!res.ok || !mediaType.startsWith("image/")) {
		throw new Error(`Downloading ${o.primaryImage} failed: HTTP ${res.status}`);
	}
	return {
		title,
		image: { file: new Uint8Array(await res.arrayBuffer()), mediaType },
		details: {
			met: {
				objectID: o.objectID,
				title: o.title,
				artist: o.artistDisplayName,
				date: o.objectDate,
				url: o.objectURL,
				image: o.primaryImage,
			},
		},
	};
}
