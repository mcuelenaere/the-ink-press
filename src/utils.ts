import fs from "node:fs";

export function sleep(ms: number) {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function retry<T>(
	label: string,
	fn: () => Promise<T>,
	attempts = 5,
	delayMs = 30_000,
): Promise<T> {
	for (let attempt = 1; ; attempt++) {
		try {
			return await fn();
		} catch (err) {
			logStatus(
				`${label}: attempt ${attempt}/${attempts} failed: ${err instanceof Error ? err.message : String(err)}`,
			);
			if (attempt >= attempts) throw err;
			logStatus(`${label}: retrying in ${delayMs / 1000}s...`);
			await sleep(delayMs);
		}
	}
}

export function isoTimestampForPath(d = new Date()) {
	// 2025-12-24T13-40-12Z
	return d
		.toISOString()
		.replace(/\.\d{3}Z$/, "Z")
		.replaceAll(":", "-");
}

export async function mkdirp(dir: string) {
	await fs.promises.mkdir(dir, { recursive: true });
}

export async function writeJson(filePath: string, data: unknown) {
	await fs.promises.writeFile(
		filePath,
		`${JSON.stringify(data, null, 2)}\n`,
		"utf8",
	);
}

export function getRequiredEnv(name: string) {
	const v = process.env[name];
	if (!v) throw new Error(`Missing required environment variable: ${name}`);
	return v;
}

export function fileExtensionFromMediaType(mediaType: string): string {
	if (mediaType === "image/png") return "png";
	if (mediaType === "image/jpeg") return "jpg";
	if (mediaType === "image/webp") return "webp";
	return "bin";
}

export function logStatus(message: string) {
	const ts = new Date().toISOString();
	// eslint-disable-next-line no-console
	console.log(`[${ts}] ${message}`);
}

export async function getJson<T>(url: string, retries = 2): Promise<T> {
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
