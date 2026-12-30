import fs from "node:fs";
import path from "node:path";
import { Command } from "commander";

import {
	CHATGPT_HEADLINES_MODEL,
	checkFraming,
	closestAspectRatio,
	GEMINI_HEADLINES_MODEL,
	generateImage,
	HEADLINES_MODEL,
	IMAGE_MODEL,
} from "./ai";
import {
	availableConcepts,
	CONCEPTS,
	type ConceptId,
	createPiece,
	defaultEdition,
	type Edition,
	type HistoryEntry,
	loadHistory,
	needsAi,
	parseConcepts,
	pickConcept,
	saveHistory,
} from "./concepts";
import { createTarget, TARGET_NAMES, type Target } from "./targets";
import {
	fileExtensionFromMediaType,
	getRequiredEnv,
	isoTimestampForPath,
	logStatus,
	mkdirp,
	retry,
	writeJson,
} from "./utils";

type CliOptions = {
	prompt: string;
	headlines: number;
	out: string;
	noImage: boolean;
	upload: boolean;
	rssFeeds: string[];
	concepts: ConceptId[];
	target: string;
	edition?: Edition;
	caption: boolean;
};

function collectRssFeeds(value: string, previous: string[]) {
	const parts = value
		.split(",")
		.map((part) => part.trim())
		.filter(Boolean);
	return previous.concat(parts);
}

function normalizeRssFeeds(values: string[]): string[] {
	const unique = new Set<string>();
	const feeds: string[] = [];

	for (const value of values) {
		const trimmed = value.trim();
		if (!trimmed) continue;
		let url: URL;
		try {
			url = new URL(trimmed);
		} catch {
			throw new Error(`Invalid RSS feed URL: ${trimmed}`);
		}
		if (url.protocol !== "http:" && url.protocol !== "https:") {
			throw new Error(`RSS feed URL must be http or https: ${url.toString()}`);
		}
		const normalized = url.toString();
		if (!unique.has(normalized)) {
			unique.add(normalized);
			feeds.push(normalized);
		}
	}

	return feeds;
}

function parseCliArgs(argv: string[]): CliOptions {
	const program = new Command();

	program
		.name("the-ink-press")
		.description(
			"Daily generated art for e-ink displays: pick a concept (news, film scenes, weather, ...), paint it, send it to a display.",
		)
		.option(
			"--concept <list>",
			`What to show, comma-separated; one is picked at random per run (${CONCEPTS.join(", ")}; "art" = all but news)`,
			"news",
		)
		.option(
			"--target <name>",
			`Display to send to (${TARGET_NAMES.join(", ")})`,
			"inkposter",
		)
		.option(
			"--edition <edition>",
			"morning or evening (default: by local time)",
		)
		.option("--no-caption", "No caption text in generated art (news keeps it)")
		.option(
			"--query <string>",
			"News: prompt for web search + daily brief summary",
			"top news headlines today",
		)
		.option(
			"--headlines <n>",
			"News: number of headlines to include",
			(v) => Number(v),
			10,
		)
		.option(
			"--rss <url>",
			"News: RSS feed URL (repeatable or comma-separated)",
			collectRssFeeds,
			[],
		)
		.option("--out <path>", "Output directory", "./out")
		.option("--no-image", "Skip image generation (debug)")
		.option("--upload", "Send the image to the target display", false)
		.parse(argv);

	const opts = program.opts<{
		concept: string;
		target: string;
		edition?: string;
		caption: boolean;
		query: string;
		headlines: number;
		out: string;
		image: boolean;
		upload: boolean;
		rss: string[];
	}>();

	if (
		!Number.isInteger(opts.headlines) ||
		opts.headlines <= 0 ||
		opts.headlines > 50
	) {
		throw new Error(
			`--headlines must be an integer between 1 and 50 (got: ${String(opts.headlines)})`,
		);
	}

	if (
		opts.edition !== undefined &&
		opts.edition !== "morning" &&
		opts.edition !== "evening"
	) {
		throw new Error(
			`--edition must be morning or evening (got: ${opts.edition})`,
		);
	}

	const rssFeeds = normalizeRssFeeds(opts.rss);

	return {
		prompt: opts.query,
		headlines: opts.headlines,
		out: opts.out,
		noImage: !opts.image,
		upload: opts.upload,
		rssFeeds,
		concepts: parseConcepts(opts.concept),
		target: opts.target,
		edition: opts.edition,
		caption: opts.caption,
	};
}

function errorInfo(err: unknown) {
	return err instanceof Error
		? { message: err.message, stack: err.stack }
		: { message: String(err) };
}

async function runCycle(
	cli: CliOptions,
	concept: ConceptId,
	target: Target,
	history: HistoryEntry[],
) {
	const startedAt = new Date();
	const edition = cli.edition ?? defaultEdition(startedAt);
	const aspectRatio = target.size ? closestAspectRatio(target.size) : undefined;
	const reporter = { info: (m: string) => logStatus(m) };

	const runId = isoTimestampForPath(startedAt);
	const runDir = path.resolve(cli.out, runId);
	await mkdirp(runDir);

	logStatus(
		`Cycle start (runId=${runId}, concept=${concept}, target=${cli.target}, edition=${edition})`,
	);
	logStatus(`Preparing output dir: ${runDir}`);

	const manifest: Record<string, unknown> = {
		runId,
		startedAt: startedAt.toISOString(),
		concept,
		target: cli.target,
		edition,
		aspectRatio,
		...(concept === "news"
			? {
					prompt: cli.prompt,
					query: cli.prompt,
					requestedHeadlineCount: cli.headlines,
					rssFeeds: cli.rssFeeds.length > 0 ? cli.rssFeeds : undefined,
				}
			: {}),
		models: needsAi(concept)
			? {
					...(concept === "news"
						? {
								chatgptHeadlines: `gateway:${CHATGPT_HEADLINES_MODEL} (with openai.web_search)`,
								geminiHeadlines: `gateway:${GEMINI_HEADLINES_MODEL} (with google.google_search)`,
							}
						: {}),
					brief: `gateway:${HEADLINES_MODEL}`,
					image: cli.noImage ? null : `gateway:${IMAGE_MODEL}`,
				}
			: undefined,
	};

	try {
		const piece = await createPiece(concept, {
			now: startedAt,
			edition,
			caption: cli.caption,
			size: target.size,
			history,
			news: {
				prompt: cli.prompt,
				rssFeeds: cli.rssFeeds.length > 0 ? cli.rssFeeds : undefined,
				maxHeadlines: cli.headlines,
			},
			reporter,
		});
		logStatus(`Piece: ${piece.title}`);
		Object.assign(manifest, piece.details, {
			title: piece.title,
			captionText: piece.captionText,
		});

		logStatus(`Writing piece text files...`);
		const textFiles: Record<string, string | undefined> = {
			...piece.files,
			"caption.txt": piece.captionText,
			"image-prompt.txt": piece.imagePrompt,
		};
		for (const [name, text] of Object.entries(textFiles)) {
			if (text === undefined) continue;
			await fs.promises.writeFile(path.join(runDir, name), `${text}\n`, "utf8");
		}

		if (!cli.noImage) {
			let image = piece.image;
			if (!image && piece.imagePrompt) {
				logStatus(
					`Image generation: starting (model=gateway:${IMAGE_MODEL}, aspectRatio=${aspectRatio ?? "default"})`,
				);
				// The image model sometimes still draws a border or caption strip;
				// regenerate up to twice when a vision check spots one.
				let imageResult: Awaited<ReturnType<typeof generateImage>>;
				for (let attempt = 1; ; attempt++) {
					imageResult = await generateImage({
						imagePrompt: piece.imagePrompt,
						captionText: piece.captionText,
						aspectRatio,
						reporter,
					});
					if (!imageResult.image || attempt === 3) break;
					const framing = await checkFraming(imageResult.image, reporter).catch(
						(err) => {
							logStatus(`Framing check failed, keeping the image: ${err}`);
							return { framed: false, reason: "check failed" };
						},
					);
					if (!framing.framed) break;
					logStatus(
						`Image generation: attempt ${attempt} has a drawn border or strip (${framing.reason}); regenerating`,
					);
				}
				manifest.image = {
					mediaType: imageResult.image?.mediaType ?? null,
					hadImageFile: Boolean(imageResult.image),
					modelText: imageResult.rawText?.slice(0, 4000) ?? "",
				};
				image = imageResult.image;
				if (!image) {
					logStatus(
						`Image generation: no image file returned; writing debug file`,
					);
					await fs.promises.writeFile(
						path.join(runDir, "image-generation.txt"),
						`No image file was returned.\n\nModel text output:\n${imageResult.rawText}\n`,
						"utf8",
					);
				}
			}

			if (image) {
				const ext = fileExtensionFromMediaType(image.mediaType);
				const outPath = path.join(runDir, `image.${ext}`);
				logStatus(
					`Writing image file: ${path.basename(outPath)} (${image.mediaType}, ${image.file.byteLength} bytes)`,
				);
				await fs.promises.writeFile(outPath, image.file);
				manifest.image = {
					...(manifest.image as object),
					mediaType: image.mediaType,
					file: path.basename(outPath),
				};
				saveHistory(history, {
					at: startedAt.toISOString(),
					concept,
					title: piece.title,
				});

				if (cli.upload) {
					const label = `Delivery (${cli.target})`;
					logStatus(`${label}: starting`);
					const file = image.file;
					try {
						const details = await retry(label, () => target.show(file));
						manifest.delivery = {
							target: cli.target,
							uploaded: true,
							...details,
						};
						logStatus(`${label}: complete`);
					} catch (err) {
						logStatus(`${label}: giving up`);
						manifest.delivery = {
							target: cli.target,
							uploaded: false,
							error: errorInfo(err),
						};
					}
				}
			}
		}

		manifest.finishedAt = new Date().toISOString();
		manifest.status = "ok";
		logStatus(`Cycle done (ok)`);
	} catch (err) {
		manifest.finishedAt = new Date().toISOString();
		manifest.status = "error";
		manifest.error = errorInfo(err);
		logStatus(`Cycle done (error)`);
		throw err;
	} finally {
		logStatus(`Writing manifest.json`);
		await writeJson(path.join(runDir, "manifest.json"), manifest);
		// Helpful pointer in logs:
		// eslint-disable-next-line no-console
		console.log(`Wrote run output to: ${runDir}`);
	}
}

async function main() {
	const cli = parseCliArgs(process.argv);
	const history = loadHistory();
	const concept = pickConcept(availableConcepts(cli.concepts), history);
	// Used for the LLM brief steps and the Gemini image step.
	if (needsAi(concept)) getRequiredEnv("AI_GATEWAY_API_KEY");

	// Connect to the display first (e.g. Home Assistant check) so bad credentials
	// fail before anything is generated.
	const target = await createTarget(cli.target, cli.upload);

	// eslint-disable-next-line no-console
	console.log(
		`the-ink-press starting (concept=${concept}, target=${cli.target}, noImage=${cli.noImage}, upload=${cli.upload})`,
	);

	await runCycle(cli, concept, target, history);
}

main().catch((err) => {
	// eslint-disable-next-line no-console
	console.error(err);
	process.exitCode = 1;
});
