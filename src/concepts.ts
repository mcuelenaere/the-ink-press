// What gets painted: each concept turns today's context into one piece.

import fs from "node:fs";
import { ResizeFit, Transformer } from "@napi-rs/image";
import { closestAspectRatio, generateArtBrief } from "./ai";
import { microSeasonFor } from "./microseasons";
import { fetchDailyNews } from "./news";
import type { Reporter } from "./reporting";
import { logStatus, sleep } from "./utils";

export const ART_CONCEPTS = [
	"movie",
	"weather",
	"microseason",
	"onthisday",
	"masterpiece",
] as const;
export const CONCEPTS = ["news", ...ART_CONCEPTS] as const;
export type ConceptId = (typeof CONCEPTS)[number];
export type Edition = "morning" | "evening";

export type Piece = {
	title: string;
	captionText?: string;
	/** Set for generated pieces. */
	imagePrompt?: string;
	/** Set for pieces that use an existing image. */
	image?: { file: Uint8Array; mediaType: string };
	/** Extra text files for the run directory. */
	files?: Record<string, string>;
	/** Merged into the run manifest. */
	details?: Record<string, unknown>;
};

export type PieceContext = {
	now: Date;
	edition: Edition;
	caption: boolean;
	/** The target's size on the wall, if known. */
	size?: { width: number; height: number };
	history: HistoryEntry[];
	news: { prompt: string; rssFeeds?: string[]; maxHeadlines: number };
	reporter: Reporter;
};

// ─────────────────────────────────────────────────────────────────────────────
// Choosing a concept
// ─────────────────────────────────────────────────────────────────────────────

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

// ─────────────────────────────────────────────────────────────────────────────
// History (to avoid repeats)
// ─────────────────────────────────────────────────────────────────────────────

export type HistoryEntry = { at: string; concept: ConceptId; title: string };

const MAX_HISTORY = 300;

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

function recentTitles(ctx: PieceContext, concept: ConceptId, max = 40) {
	return ctx.history
		.filter((e) => e.concept === concept)
		.slice(-max)
		.map((e) => e.title);
}

// ─────────────────────────────────────────────────────────────────────────────
// Concepts
// ─────────────────────────────────────────────────────────────────────────────

export async function createPiece(
	concept: ConceptId,
	ctx: PieceContext,
): Promise<Piece> {
	switch (concept) {
		case "news":
			return newsPiece(ctx);
		case "masterpiece":
			return masterpiecePiece(ctx);
		case "movie":
			return moviePiece(ctx);
		case "weather":
			return artPiece(ctx, await weatherLines(ctx));
		case "microseason":
			return artPiece(ctx, microSeasonLines(ctx));
		case "onthisday":
			return artPiece(ctx, await onThisDayLines(ctx));
	}
}

async function newsPiece(ctx: PieceContext): Promise<Piece> {
	const dateLabel = new Intl.DateTimeFormat("en-US", {
		year: "numeric",
		month: "short",
		day: "2-digit",
		timeZone: "UTC",
	}).format(ctx.now);
	logStatus(
		`News: starting (date=${dateLabel}, prompt=${JSON.stringify(ctx.news.prompt)}, maxHeadlines=${ctx.news.maxHeadlines}, rssFeeds=${ctx.news.rssFeeds?.length ?? 0})`,
	);
	const news = await fetchDailyNews({
		source: { prompt: ctx.news.prompt, rssFeeds: ctx.news.rssFeeds },
		dateLabel,
		maxHeadlines: ctx.news.maxHeadlines,
		reporter: ctx.reporter,
	});
	logStatus(`News: received (${news.headlines.length} headlines)`);
	return {
		title: news.captionText,
		captionText: news.captionText,
		imagePrompt: news.imagePrompt,
		files: {
			"summary.txt": news.summary,
			"concepts.txt": news.concepts.join("\n"),
		},
		details: { news, newsSources: news.sources },
	};
}

// Painters whose styles survive a 6-colour e-ink panel.
export const PAINTERS = [
	{
		name: "Utagawa Hiroshige",
		hint: "ukiyo-e woodblock print: flat colour fields, bold outlines, graded sky bands",
	},
	{
		name: "Katsushika Hokusai",
		hint: "ukiyo-e woodblock print: dynamic line, Prussian blue, stylised waves and clouds",
	},
	{
		name: "Kawase Hasui",
		hint: "shin-hanga woodblock print: quiet, atmospheric, clean shapes",
	},
	{
		name: "Georges Seurat",
		hint: "pointillism: dots of pure colour, calm geometric composition",
	},
	{
		name: "Vincent van Gogh",
		hint: "post-impressionism: thick directional brushstrokes, vivid complementary colour",
	},
	{
		name: "Alphonse Mucha",
		hint: "art nouveau poster: ornamental borders, flowing lines, flat colour",
	},
	{
		name: "Henri de Toulouse-Lautrec",
		hint: "lithographic poster: flat colour, silhouettes, bold diagonals",
	},
	{
		name: "Edward Hopper",
		hint: "American realism: hard light and shadow shapes, empty space, clean geometry",
	},
	{
		name: "Henri Matisse",
		hint: "late paper cut-outs: bold flat organic shapes of pure colour",
	},
	{
		name: "Piet Mondrian",
		hint: "De Stijl: black grid lines and primary colour blocks, the scene abstracted",
	},
	{
		name: "Gustav Klimt",
		hint: "golden phase: ornamental patterns, mosaic-like decoration",
	},
	{
		name: "Félix Vallotton",
		hint: "woodcut style: large flat black areas, crisp silhouettes, few colours",
	},
	{
		name: "Albrecht Dürer",
		hint: "engraving: fine black hatching on white, a few accent colours",
	},
	{
		name: "Gustave Doré",
		hint: "dramatic engraving: hatching, monumental scale, strong light",
	},
	{
		name: "Pieter Bruegel the Elder",
		hint: "panorama: many small figures, high horizon",
	},
	{
		name: "Henri Rousseau",
		hint: "naïve painting: layered flat foliage, crisp outlines, saturated greens",
	},
	{
		name: "Edvard Munch",
		hint: "expressionism: swirling lines, emotional colour, simplified forms",
	},
	{
		name: "Paul Gauguin",
		hint: "cloisonnism: flat bold colour areas with dark contours",
	},
	{
		name: "Hilma af Klint",
		hint: "spiritual abstraction: symmetric geometric shapes, symbolic colour",
	},
	{
		name: "René Magritte",
		hint: "surrealism: smooth clean painting, uncanny juxtapositions, clear skies",
	},
	{
		name: "Claude Monet",
		hint: "impressionism: broken strokes of light colour, forms kept bold and simple",
	},
] as const;

const WOODBLOCK_ARTISTS = [
	"Utagawa Hiroshige",
	"Katsushika Hokusai",
	"Kawase Hasui",
	"Yoshida Hiroshi",
	"Ohara Koson",
	"Tsuchiya Koitsu",
] as const;

function pick<T>(items: readonly T[]): T {
	return items[Math.floor(Math.random() * items.length)] as T;
}

function listOrNone(items: string[]) {
	return items.length > 0 ? items.join("; ") : "(none)";
}

const WIKIPEDIA_API = "https://en.wikipedia.org/w/api.php";
const AFI_LIST = "AFI's 100 Years...100 Movies";

function wikipedia(params: Record<string, string>) {
	return `${WIKIPEDIA_API}?${new URLSearchParams({ format: "json", formatversion: "2", ...params })}`;
}

type Film = { qid: string; title: string; year: number; article: string };

const filmTitle = (f: Film) => `${f.title} (${f.year})`;

/**
 * Wikidata IDs of the films in AFI's 100 Years...100 Movies (1998 and 2007).
 * Wikidata doesn't record list membership, so read the list article's table.
 */
async function afiFilmIds(): Promise<string[]> {
	const { parse } = await getJson<{ parse: { wikitext: string } }>(
		wikipedia({ action: "parse", page: AFI_LIST, prop: "wikitext" }),
	);
	const w = parse.wikitext;
	const table = w.slice(w.indexOf("{|"), w.indexOf("\n|}"));
	// The first link in each row is the film.
	const titles = table
		.split("\n|-")
		.map((row) => row.match(/\[\[([^\]|#]+)/)?.[1])
		.filter((t): t is string => Boolean(t));
	const ids: string[] = [];
	for (let i = 0; i < titles.length; i += 50) {
		const { query } = await getJson<{
			query: { pages: { pageprops?: { wikibase_item?: string } }[] };
		}>(
			wikipedia({
				action: "query",
				prop: "pageprops",
				ppprop: "wikibase_item",
				redirects: "1",
				titles: titles.slice(i, i + 50).join("|"),
			}),
		);
		for (const page of query.pages) {
			if (page.pageprops?.wikibase_item) ids.push(page.pageprops.wikibase_item);
		}
	}
	if (ids.length < 100) {
		throw new Error(
			`Found only ${ids.length} films in the "${AFI_LIST}" Wikipedia table (expected ~120); has the article changed?`,
		);
	}
	return ids;
}

/** Best Picture and Palme d'Or winners plus the AFI 100, with an English Wikipedia article. */
async function candidateFilms(): Promise<Film[]> {
	const afi = (await afiFilmIds()).map((id) => `wd:${id}`).join(" ");
	// People who received an award have no publication date (P577), which keeps
	// this to films without an expensive subclass-of-film walk. Many English
	// labels now live in the language-neutral "mul" label.
	const query = `SELECT ?film ?title (MIN(YEAR(?date)) AS ?year) ?article WHERE {
  { ?film wdt:P166 wd:Q102427 } UNION { ?film wdt:P166 wd:Q179808 } UNION { VALUES ?film { ${afi} } }
  ?film wdt:P577 ?date .
  OPTIONAL { ?film rdfs:label ?en FILTER(LANG(?en) = "en") }
  OPTIONAL { ?film rdfs:label ?mul FILTER(LANG(?mul) = "mul") }
  BIND(COALESCE(?en, ?mul) AS ?title)
  FILTER(BOUND(?title))
  ?article schema:about ?film ; schema:isPartOf <https://en.wikipedia.org/> .
} GROUP BY ?film ?title ?article`;
	type Row = Record<"film" | "title" | "year" | "article", { value: string }>;
	const { results } = await getJson<{ results: { bindings: Row[] } }>(
		`https://query.wikidata.org/sparql?${new URLSearchParams({ format: "json", query })}`,
	);
	const films = new Map<string, Film>();
	for (const r of results.bindings) {
		const qid = r.film.value.split("/").pop() ?? "";
		films.set(qid, {
			qid,
			title: r.title.value,
			year: Number(r.year.value),
			article: r.article.value,
		});
	}
	if (films.size === 0) throw new Error("Wikidata returned no candidate films");
	return [...films.values()];
}

/** The level-2 "Plot" (or "Synopsis") section of a plain-text Wikipedia extract. */
export function plotSection(extract: string): string | undefined {
	const heading = extract.match(/^== *(Plot|Plot summary|Synopsis) *== *$/im);
	if (heading?.index === undefined) return undefined;
	const rest = extract.slice(heading.index + heading[0].length);
	const end = rest.search(/^==[^=]/m); // next level-2 heading; subsections stay
	return (end === -1 ? rest : rest.slice(0, end)).trim() || undefined;
}

async function filmPlot(film: Film): Promise<string | undefined> {
	const title = decodeURIComponent(
		film.article.slice(film.article.indexOf("/wiki/") + 6),
	).replaceAll("_", " ");
	const { query } = await getJson<{ query: { pages: { extract?: string }[] } }>(
		wikipedia({
			action: "query",
			prop: "extracts",
			explaintext: "1",
			redirects: "1",
			titles: title,
		}),
	);
	return plotSection(query.pages[0]?.extract ?? "");
}

/** A celebrated film's scene, chosen from its Wikipedia plot, painted by a classic painter. */
async function moviePiece(ctx: PieceContext): Promise<Piece> {
	const shown = new Set(recentTitles(ctx, "movie", MAX_HISTORY));
	let films = (await candidateFilms()).filter((f) => !shown.has(filmTitle(f)));
	for (let attempt = 0; attempt < 5 && films.length > 0; attempt++) {
		const film = pick(films);
		const plot = await filmPlot(film);
		if (!plot) {
			logStatus(
				`Movie: no plot section for ${filmTitle(film)}, trying another`,
			);
			films = films.filter((f) => f !== film);
			continue;
		}
		const painter = pick(PAINTERS);
		logStatus(`Movie: ${filmTitle(film)}, after ${painter.name}`);
		const piece = await artPiece(ctx, [
			`Concept: a scene from the film "${film.title}" (${film.year}), re-imagined as if painted by ${painter.name} (${painter.hint}).`,
			`Choose ONE iconic, instantly recognisable scene, taken only from the plot summary below: do not invent events that are not in it. Prefer a scene that suits the ${ctx.edition}, and skip violent ones.`,
			`The artist sets only the technique, palette and composition. Keep the film's own world: its characters (their ethnicity, age and gender), costumes, setting, country and period, as the plot describes them. Do not move the scene into the artist's own country or era.`,
			`Evoke the scene through setting, composition, costume, props and colour. Figures are painted in the artist's manner, not as photo-real likenesses of actors.`,
			`Plot summary (from Wikipedia):`,
			`"""`,
			plot.slice(0, 8000),
			`"""`,
			`Title format: "${filmTitle(film)}". Caption format: "${filmTitle(film)}, after ${painter.name}".`,
		]);
		return {
			...piece,
			title: filmTitle(film),
			files: { ...piece.files, "plot.txt": plot },
			details: {
				movie: {
					title: film.title,
					year: film.year,
					painter: painter.name,
					wikidataId: film.qid,
					wikidataUrl: `https://www.wikidata.org/wiki/${film.qid}`,
					wikipediaUrl: film.article,
				},
			},
		};
	}
	throw new Error("No unshown film with a Wikipedia plot section found");
}

function describeWeatherCode(code: number): string {
	if (code === 0) return "clear sky";
	if (code === 1) return "mainly clear";
	if (code === 2) return "partly cloudy";
	if (code === 3) return "overcast";
	if (code === 45 || code === 48) return "fog";
	if (code >= 51 && code <= 57) return "drizzle";
	if (code >= 61 && code <= 67) return "rain";
	if (code >= 71 && code <= 77) return "snow";
	if (code >= 80 && code <= 82) return "rain showers";
	if (code >= 85 && code <= 86) return "snow showers";
	if (code >= 95) return "thunderstorm";
	return `WMO weather code ${code}`;
}

type OpenMeteoDaily = {
	daily: {
		time: string[];
		weather_code: number[];
		temperature_2m_max: number[];
		temperature_2m_min: number[];
		precipitation_sum: number[];
		wind_speed_10m_max: number[];
	};
};

async function weatherLines(ctx: PieceContext): Promise<string[]> {
	const lat = process.env.ART_LATITUDE;
	const lon = process.env.ART_LONGITUDE;
	const place =
		process.env.ART_PLACE ??
		`the area around latitude ${lat}, longitude ${lon}`;
	// The evening piece previews tomorrow.
	const i = ctx.edition === "morning" ? 0 : 1;
	const { daily: d } = await getJson<OpenMeteoDaily>(
		`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
			"&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max" +
			"&timezone=auto&forecast_days=2",
	);
	const weekday = new Intl.DateTimeFormat("en-US", { weekday: "long" }).format(
		new Date(`${d.time[i]}T12:00:00`),
	);
	const conditions = describeWeatherCode(d.weather_code[i] ?? -1);
	const min = Math.round(d.temperature_2m_min[i] ?? 0);
	const max = Math.round(d.temperature_2m_max[i] ?? 0);
	return [
		`Concept: the weather forecast for ${weekday} (${i === 0 ? "today" : "tomorrow"}) in ${place}, painted as a landscape.`,
		`Forecast: ${conditions}, ${min} to ${max} °C, ${d.precipitation_sum[i]} mm precipitation, wind up to ${Math.round(d.wind_speed_10m_max[i] ?? 0)} km/h.`,
		`Paint recognisable scenery typical of that place and season under exactly this weather.`,
		`Choose the artist whose style best fits this weather from: ${PAINTERS.map((p) => p.name).join(", ")}.`,
		`Vary the artist; recent weather pieces were: ${listOrNone(recentTitles(ctx, "weather", 10))}.`,
		`Title format: "<weekday>, <conditions>, after <artist>". Caption format: "${weekday} · ${conditions} · ${min}–${max} °C".`,
	];
}

function microSeasonLines(ctx: PieceContext): string[] {
	const { season, next } = microSeasonFor(ctx.now);
	const fmt = new Intl.DateTimeFormat("en-US", {
		month: "short",
		day: "numeric",
	});
	const year = ctx.now.getFullYear();
	const from = fmt.format(new Date(year, season.start[0] - 1, season.start[1]));
	// Day 0 of a month is the last day of the previous one.
	const to = fmt.format(new Date(year, next.start[0] - 1, next.start[1] - 1));
	const artist = pick(WOODBLOCK_ARTISTS);
	return [
		`Concept: the current Japanese micro-season (one of the 72 kō), "${season.english}" (${season.romaji}), ${from} – ${to}.`,
		`Paint it as a Japanese woodblock print in the manner of ${artist}: a ${ctx.edition === "morning" ? "dawn or morning" : "dusk or night"} scene that shows the micro-season's image, literally and poetically.`,
		`Title format: "${season.english}, after ${artist}". Caption format: "${season.english} · ${from} – ${to}".`,
	];
}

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

function orientationOf(size: PieceContext["size"]) {
	if (!size) return "rectangular";
	if (size.width > size.height) return "landscape";
	return size.width < size.height ? "portrait" : "square";
}

/** Shared rules for every generated art concept; `lines` describes the concept. */
async function artPiece(ctx: PieceContext, lines: string[]): Promise<Piece> {
	const orientation = orientationOf(ctx.size);
	const ratio = ctx.size ? ` (${closestAspectRatio(ctx.size)})` : "";
	const longDate = new Intl.DateTimeFormat("en-US", {
		weekday: "long",
		year: "numeric",
		month: "long",
		day: "numeric",
	}).format(ctx.now);
	const mood =
		ctx.edition === "morning"
			? "bright, fresh morning light; uplifting"
			: "calm, quiet evening or night; restful";

	const prompt = [
		`You curate a one-artwork home gallery: a ${orientation} colour e-ink canvas in a bedroom.`,
		`Today is ${longDate}. This is the ${ctx.edition} piece.`,
		``,
		...lines,
		``,
		`Write:`,
		`- title: following the title format above.`,
		ctx.caption
			? `- captionText: following the caption format above, at most ~12 words.`
			: `- captionText: an empty string.`,
		`- imagePrompt: a detailed prompt for ONE finished artwork, written for an image model.`,
		``,
		`The imagePrompt must:`,
		`- Name the artist and describe the technique, so the style is unmistakable.`,
		`- Suit a 6-colour e-ink panel (black, white, red, yellow, blue, green, dithered): flat areas of clear colour, bold outlines, strong contrast, simple shapes. Avoid soft gradients, fine texture, tiny details and large muddy brown or grey areas (pure black is fine).`,
		`- Compose for a ${orientation} canvas${ratio}, with nothing important near the outer edges.`,
		`- Set the mood: ${mood}.`,
		`- Stay bedroom-appropriate: nothing violent, gory, frightening or sexual.`,
		`- Be full-bleed: the painted scene fills the whole canvas to every edge, with no border, margin, mat, frame, paper edge or blank band (the display already hangs in a physical frame). Do not depict a screen, poster, mockup, wall or museum.`,
		ctx.caption
			? `- Ask for the captionText as small, tasteful, legible text painted inside the scene itself, centred near the bottom and well inside the edges (the outer 5% may be cropped), set on a calm area of the picture so it stays readable; not on a separate strip or label.`
			: `- State that the image contains no text, letters, numbers or signatures.`,
		``,
		`Return JSON matching the schema exactly.`,
	].join("\n");

	const brief = await generateArtBrief({ prompt, reporter: ctx.reporter });
	return {
		title: brief.title,
		captionText: ctx.caption ? brief.captionText : undefined,
		imagePrompt: brief.imagePrompt,
		files: { "brief-prompt.txt": prompt },
	};
}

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
async function masterpiecePiece(ctx: PieceContext): Promise<Piece> {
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

async function getJson<T>(url: string, retries = 2): Promise<T> {
	const res = await fetch(url, {
		headers: { "User-Agent": "the-ink-press/0.1", Accept: "application/json" },
		signal: AbortSignal.timeout(30_000),
	});
	const { origin, pathname } = new URL(url);
	if ((res.status === 429 || res.status === 503) && retries > 0) {
		// Rate limited or busy (Wikimedia, Met): wait as asked, capped at 30s.
		const wait = Math.min(Number(res.headers.get("retry-after")) || 5, 30);
		logStatus(
			`GET ${origin}${pathname}: HTTP ${res.status}, retrying in ${wait}s`,
		);
		await sleep(wait * 1000);
		return getJson(url, retries - 1);
	}
	if (!res.ok) {
		throw new Error(`GET ${origin}${pathname} failed: HTTP ${res.status}`);
	}
	return (await res.json()) as T;
}
