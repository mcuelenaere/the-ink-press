import { fetchDailyNews } from "../news";
import { logStatus } from "../utils";
import type { Piece, PieceContext } from "./types";

export async function newsPiece(ctx: PieceContext): Promise<Piece> {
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
