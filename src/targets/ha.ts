// Shared Home Assistant REST API client used by HA-backed display targets.

import { getRequiredEnv } from "../utils";

export type HomeAssistant = { url: string; token: string };

export function getHomeAssistant(): HomeAssistant {
	return {
		url: getRequiredEnv("HA_URL").replace(/\/+$/, ""),
		token: getRequiredEnv("HA_TOKEN"),
	};
}

export async function haRequest(
	ha: HomeAssistant,
	path: string,
	body?: Record<string, unknown>,
): Promise<Response> {
	const res = await fetch(`${ha.url}${path}`, {
		method: body ? "POST" : "GET",
		headers: {
			Authorization: `Bearer ${ha.token}`,
			"Content-Type": "application/json",
		},
		body: body ? JSON.stringify(body) : undefined,
		signal: AbortSignal.timeout(180_000),
	});
	if (!res.ok) {
		const text = await res.text().catch(() => "");
		throw new Error(
			`Home Assistant ${path} failed: HTTP ${res.status} ${text.slice(0, 300)}`,
		);
	}
	return res;
}
