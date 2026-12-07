import { getJson } from "../utils";
import { artPiece, listOrNone, PAINTERS } from "./art";
import { recentTitles } from "./history";
import type { Piece, PieceContext } from "./types";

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

export async function weatherPiece(ctx: PieceContext): Promise<Piece> {
	return artPiece(ctx, await weatherLines(ctx));
}
