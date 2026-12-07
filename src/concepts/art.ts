// Shared by every generated (AI) concept: painters and the art-brief prompt.

import { closestAspectRatio, generateArtBrief } from "../ai";
import type { Piece, PieceContext } from "./types";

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

export const WOODBLOCK_ARTISTS = [
	"Utagawa Hiroshige",
	"Katsushika Hokusai",
	"Kawase Hasui",
	"Yoshida Hiroshi",
	"Ohara Koson",
	"Tsuchiya Koitsu",
] as const;

export function pick<T>(items: readonly T[]): T {
	return items[Math.floor(Math.random() * items.length)] as T;
}

export function listOrNone(items: string[]) {
	return items.length > 0 ? items.join("; ") : "(none)";
}

function orientationOf(size: PieceContext["size"]) {
	if (!size) return "rectangular";
	if (size.width > size.height) return "landscape";
	return size.width < size.height ? "portrait" : "square";
}

/** Shared rules for every generated art concept; `lines` describes the concept. */
export async function artPiece(
	ctx: PieceContext,
	lines: string[],
): Promise<Piece> {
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
