import { getJson, logStatus } from "../utils";
import { artPiece, PAINTERS, pick } from "./art";
import { MAX_HISTORY, recentTitles } from "./history";
import type { Piece, PieceContext } from "./types";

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

/**
 * Wikipedia language editions a film needs to count as widely known. Award
 * lists carry a long tail of films few people have heard of (1930s Best
 * Picture nominees, art-house Palme d'Or winners); this cuts that tail and
 * leaves ~330 films, mostly from 1990 on.
 */
const MIN_SITELINKS = 50;

/**
 * Widely known films from Best Picture winners and nominees, Palme d'Or
 * winners, Best Animated Feature winners and nominees and the AFI 100, with an
 * English Wikipedia article.
 */
async function candidateFilms(): Promise<Film[]> {
	const afi = (await afiFilmIds()).map((id) => `wd:${id}`).join(" ");
	// People who received an award have no publication date (P577), which keeps
	// this to films without an expensive subclass-of-film walk. Many English
	// labels now live in the language-neutral "mul" label.
	const query = `SELECT ?film ?title (MIN(YEAR(?date)) AS ?year) ?article WHERE {
  { ?film wdt:P166|wdt:P1411 wd:Q102427 } UNION { ?film wdt:P166 wd:Q179808 }
  UNION { ?film wdt:P166|wdt:P1411 wd:Q106800 } UNION { VALUES ?film { ${afi} } }
  ?film wikibase:sitelinks ?links FILTER(?links >= ${MIN_SITELINKS})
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
export async function moviePiece(ctx: PieceContext): Promise<Piece> {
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
