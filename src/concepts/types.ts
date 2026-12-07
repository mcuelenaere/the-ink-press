import type { Reporter } from "../reporting";
import type { HistoryEntry } from "./history";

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
