import { ResizeFit, Transformer } from "@napi-rs/image";
import { gateway, generateText, Output, streamText, zodSchema } from "ai";
import { z } from "zod";

import { logLlmStream, toOneLineJson } from "./ai-utils";
import {
	CHATGPT_HEADLINES_MODEL,
	GEMINI_HEADLINES_MODEL,
	HEADLINES_MODEL,
	IMAGE_MODEL,
	VISION_MODEL,
} from "./models";
import type { NewsHeadline } from "./news/types";
import { getReporter, type Reporter } from "./reporting";

export {
	CHATGPT_HEADLINES_MODEL,
	GEMINI_HEADLINES_MODEL,
	HEADLINES_MODEL,
	IMAGE_MODEL,
};

const DailyBriefSchema = z.object({
	summary: z.string().min(1),
	concepts: z.array(z.string().min(1)).min(1).max(3),
	captionText: z.string().min(1),
	imagePrompt: z.string().min(1),
});

export type DailyBrief = z.infer<typeof DailyBriefSchema>;

function formatHeadlines(headlines: NewsHeadline[]) {
	return headlines
		.map((headline, index) => {
			return `${index + 1}. ${headline.title} (${headline.source}) - ${headline.url}`;
		})
		.join("\n");
}

function formatHeadlinesSection(label: string, headlines: NewsHeadline[]) {
	if (headlines.length === 0) {
		return `${label}: (none)`;
	}
	return `${label}:\n${formatHeadlines(headlines)}`;
}

export async function generateDailyBrief(options: {
	prompt: string;
	chatgptHeadlines: NewsHeadline[];
	geminiHeadlines?: NewsHeadline[];
	rssHeadlines?: NewsHeadline[];
	dateLabel: string;
	reporter?: Reporter;
}): Promise<DailyBrief> {
	const {
		prompt,
		chatgptHeadlines,
		geminiHeadlines = [],
		rssHeadlines = [],
		dateLabel,
		reporter,
	} = options;

	if (
		chatgptHeadlines.length === 0 &&
		geminiHeadlines.length === 0 &&
		rssHeadlines.length === 0
	) {
		throw new Error("Daily brief requires at least one headline.");
	}

	const report = getReporter(reporter);
	const startedAt = Date.now();

	report(`BRIEF: streaming start (model=gateway:${HEADLINES_MODEL})`);
	const result = await streamText({
		model: gateway(HEADLINES_MODEL),
		output: Output.object({
			schema: zodSchema(DailyBriefSchema),
			name: "DailyBrief",
			description:
				"Summary, up to 3 visual concepts, caption text, and a painting-style image prompt for today.",
		}),
		prompt: [
			`You are generating a daily brief and an image prompt.`,
			``,
			`Today is: ${dateLabel}`,
			``,
			`User prompt:`,
			prompt,
			``,
			formatHeadlinesSection("ChatGPT web search headlines", chatgptHeadlines),
			geminiHeadlines.length > 0
				? formatHeadlinesSection("Gemini web search headlines", geminiHeadlines)
				: "",
			rssHeadlines.length > 0
				? formatHeadlinesSection("RSS feed headlines", rssHeadlines)
				: "",
			``,
			`Rules:`,
			`- Use ONLY the provided headlines; do not add new stories.`,
			`- Combine ChatGPT web search, Gemini web search, and RSS headlines when provided.`,
			`- Prefer complementary coverage: include stories that appear in only one source, not just the overlap.`,
			`- Use the user prompt to decide what to emphasize.`,
			`- Write a concise summary (5-8 sentences).`,
			`- Choose 1-3 short 'concepts' that best represent the day. This is the MAX number of concepts allowed in the image.`,
			`- The image MUST ONLY depict those concepts (no more than 3).`,
			`- Write captionText: a very brief, readable line (max ~10 words) that will be rendered as text in the image.`,
			`  - The captionText MUST include the date (${dateLabel}) in some form.`,
			`- Write an imagePrompt for a single painting (colors allowed).`,
			`  - IMPORTANT: do NOT depict an e-book, e-ink device, screen, frame, UI, newspaper page, or any kind of display showing the image.`,
			`  - IMPORTANT: do NOT depict a poster/mockup of an artwork; just paint the scene itself.`,
			`  - The imagePrompt MUST instruct the model to include the captionText as short in-image text (tasteful, legible).`,
			`  - The imagePrompt MUST include the date (${dateLabel}) explicitly.`,
			``,
			`Return JSON matching the schema exactly.`,
		].join("\n"),
	});

	await logLlmStream(report, result.stream, "BRIEF");

	const out = await result.output;
	report(`BRIEF: done (ms=${Date.now() - startedAt})`);
	return out;
}

const ArtBriefSchema = z.object({
	title: z.string().min(1),
	captionText: z.string(),
	imagePrompt: z.string().min(1),
});

export type ArtBrief = z.infer<typeof ArtBriefSchema>;

/** One structured LLM call that turns a concept's context into an image prompt. */
export async function generateArtBrief(options: {
	prompt: string;
	reporter?: Reporter;
}): Promise<ArtBrief> {
	const report = getReporter(options.reporter);
	const startedAt = Date.now();

	report(`ART BRIEF: streaming start (model=gateway:${HEADLINES_MODEL})`);
	const result = await streamText({
		model: gateway(HEADLINES_MODEL),
		output: Output.object({
			schema: zodSchema(ArtBriefSchema),
			name: "ArtBrief",
			description: "Title, caption text and image prompt for one artwork.",
		}),
		prompt: options.prompt,
	});

	await logLlmStream(report, result.stream, "ART BRIEF");

	const out = await result.output;
	report(`ART BRIEF: done (ms=${Date.now() - startedAt})`);
	return out;
}

const ASPECT_RATIOS = [
	"1:1",
	"2:3",
	"3:2",
	"3:4",
	"4:3",
	"4:5",
	"5:4",
	"9:16",
	"16:9",
	"21:9",
] as const;

export type AspectRatio = (typeof ASPECT_RATIOS)[number];

/** The supported aspect ratio closest to the given size (compared in log space). */
export function closestAspectRatio(size: {
	width: number;
	height: number;
}): AspectRatio {
	const target = Math.log(size.width / size.height);
	const distance = (ratio: AspectRatio) => {
		const [w, h] = ratio.split(":").map(Number) as [number, number];
		return Math.abs(Math.log(w / h) - target);
	};
	return ASPECT_RATIOS.reduce((best, r) =>
		distance(r) < distance(best) ? r : best,
	);
}

export async function generateImage(options: {
	imagePrompt: string;
	captionText?: string;
	aspectRatio?: AspectRatio;
	reporter?: Reporter;
}): Promise<{
	image?: { file: Uint8Array; mediaType: string };
	rawText: string;
}> {
	const { imagePrompt, captionText, aspectRatio, reporter } = options;
	const report = reporter?.info ?? (() => {});
	const startedAt = Date.now();

	report(`IMAGE: streaming start (model=gateway:${IMAGE_MODEL})`);
	const result = await streamText({
		model: gateway(IMAGE_MODEL),
		maxRetries: 2,
		providerOptions: {
			google: {
				responseModalities: ["IMAGE"],
				thinkingConfig: { thinkingLevel: "high" },
				...(aspectRatio
					? { imageConfig: { aspectRatio, imageSize: "2K" } }
					: {}),
			},
		},
		prompt: [
			`Generate exactly one image based on this prompt.`,
			`Do not return any additional text unless necessary.`,
			captionText
				? `Paint this exact short text, small and legible, into the scene itself near the bottom (not on a separate strip, border, banner or label): ${captionText}`
				: "",
			aspectRatio ? `The image must have a ${aspectRatio} aspect ratio.` : "",
			``,
			imagePrompt,
		].join("\n"),
	});

	for await (const part of result.stream) {
		if (part.type === "finish") {
			report(`IMAGE: stream finish (finishReason=${part.finishReason})`);
		}
	}

	const files = await result.files;
	const imageFile = files.find((f) => f.mediaType.startsWith("image/"));
	report(
		`IMAGE: done (ms=${Date.now() - startedAt}, files=${files.length}, mediaTypes=${toOneLineJson(files.map((f) => f.mediaType))})`,
	);

	return {
		image: imageFile
			? { file: imageFile.uint8Array, mediaType: imageFile.mediaType }
			: undefined,
		rawText: await result.text,
	};
}

const FramingSchema = z.object({
	framed: z.boolean(),
	reason: z.string(),
});

/**
 * Asks a vision model whether a generated painting sits inside a drawn border, mat
 * or caption strip. Pixel statistics can't tell such a strip from a plain sky,
 * wall or tabletop in the scene; a model can.
 */
export async function checkFraming(
	image: { file: Uint8Array },
	reporter?: Reporter,
): Promise<z.infer<typeof FramingSchema>> {
	const report = getReporter(reporter);
	const small = await new Transformer(image.file)
		.resize({ width: 768, fit: ResizeFit.Inside })
		.jpeg(85);
	const { output } = await generateText({
		model: gateway(VISION_MODEL),
		output: Output.object({
			schema: zodSchema(FramingSchema),
			name: "Framing",
		}),
		messages: [
			{
				role: "user",
				content: [
					{
						type: "text",
						text: [
							"This image should be a full-bleed painting: the scene fills the canvas to every edge, with any caption painted inside the scene.",
							"framed = true if the painting instead has something that is not part of the scene along an edge: a border, frame, mat, margin, paper edge, or a plain band or strip (for example a strip under the picture that holds the caption).",
							"Plain areas that belong to the scene (sky, fog, a wall, a tabletop, snow) do not count, even with the caption on them.",
							"Give a one-sentence reason.",
						].join("\n"),
					},
					{ type: "file", data: small, mediaType: "image/jpeg" },
				],
			},
		],
	});
	report(`FRAMING: framed=${output.framed} (${output.reason})`);
	return output;
}
