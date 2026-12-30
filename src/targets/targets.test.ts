import { afterEach, expect, test } from "bun:test";
import { Transformer } from "@napi-rs/image";
import { closestAspectRatio } from "../ai";
import { createTarget, wallSize } from ".";
import { parseFrameModel } from "./inkposter";

const ENV_KEYS = [
	"HA_URL",
	"HA_TOKEN",
	"INKPOSTER_ENTITY",
	"INKPOSTER_FRAME_MODEL",
	"INKPOSTER_ROTATE",
] as const;

const savedEnv = new Map<string, string | undefined>();
const originalFetch = globalThis.fetch;

function setEnv(values: Partial<Record<(typeof ENV_KEYS)[number], string>>) {
	for (const key of ENV_KEYS) {
		if (!savedEnv.has(key)) savedEnv.set(key, process.env[key]);
		if (key in values) process.env[key] = values[key];
		else delete process.env[key];
	}
}

function mockFetch(
	handler: (url: string, init?: RequestInit) => Promise<Response>,
) {
	globalThis.fetch = Object.assign(
		(input: string | URL | Request, init?: RequestInit) =>
			handler(typeof input === "string" ? input : input.toString(), init),
		{ preconnect: originalFetch.preconnect },
	) as typeof fetch;
}

afterEach(() => {
	for (const [key, value] of savedEnv) {
		if (value === undefined) delete process.env[key];
		else process.env[key] = value;
	}
	savedEnv.clear();
	globalThis.fetch = originalFetch;
});

async function samplePng(width = 80, height = 60): Promise<Uint8Array> {
	const rgba = new Uint8Array(width * height * 4);
	for (let i = 0; i < rgba.length; i += 4) {
		rgba[i] = (i * 13) % 256;
		rgba[i + 1] = (i * 29) % 256;
		rgba[i + 2] = (i * 47) % 256;
		rgba[i + 3] = 255;
	}
	return new Uint8Array(
		await Transformer.fromRgbaPixels(rgba, width, height).png(),
	);
}

test("aspect ratio follows the wall size", () => {
	const bloomin8 = wallSize({ width: 2160, height: 3060 }, 90);
	expect(bloomin8).toEqual({ width: 3060, height: 2160 });
	expect(closestAspectRatio(bloomin8)).toBe("3:2");
	expect(closestAspectRatio({ width: 2160, height: 3060 })).toBe("2:3");
	expect(closestAspectRatio({ width: 2560, height: 1440 })).toBe("16:9");
	expect(closestAspectRatio({ width: 1200, height: 1600 })).toBe("3:4");
});

test("unknown target names fail with the valid list", () => {
	expect(() => createTarget("nope", false)).toThrow("inkposter, bloomin8");
});

test("inkposter frame model parsing accepts canonical and shorthand names", () => {
	expect(parseFrameModel("Frame_13_3")).toBe("Frame_13_3");
	expect(parseFrameModel("13.3")).toBe("Frame_13_3");
	expect(parseFrameModel("Frame_28_5")).toBe("Frame_28_5");
	expect(parseFrameModel("28.5")).toBe("Frame_28_5");
	expect(parseFrameModel("Frame_31_5")).toBe("Frame_31_5");
	expect(parseFrameModel("31.5")).toBe("Frame_31_5");
	expect(() => parseFrameModel("99.9")).toThrow(
		"Invalid INKPOSTER_FRAME_MODEL",
	);
});

test("inkposter dry run needs no HA credentials and respects model + rotation", async () => {
	setEnv({ INKPOSTER_FRAME_MODEL: "31.5", INKPOSTER_ROTATE: "90" });
	const target = await createTarget("inkposter", false);
	expect(target.size).toEqual({ width: 1440, height: 2560 });
	await expect(target.show(new Uint8Array())).rejects.toThrow(
		'Target "inkposter" was created without --upload',
	);
});

test("inkposter auto-detects frame model from HA and uploads via ha_inkposter", async () => {
	setEnv({
		HA_URL: "http://ha.local:8123/",
		HA_TOKEN: "secret-token",
		INKPOSTER_ENTITY: "media_player.living_room_inkposter_display",
	});

	const calls: Array<{
		url: string;
		method: string;
		body?: Record<string, unknown>;
	}> = [];
	mockFetch(async (url, init) => {
		const method = init?.method ?? "GET";
		const body = init?.body
			? (JSON.parse(String(init.body)) as Record<string, unknown>)
			: undefined;
		calls.push({ url, method, body });
		const headers = init?.headers as Record<string, string> | undefined;
		expect(headers?.Authorization).toBe("Bearer secret-token");

		if (
			url.endsWith("/api/states/media_player.living_room_inkposter_display")
		) {
			return new Response(JSON.stringify({ state: "on" }), { status: 200 });
		}
		if (url.endsWith("/api/template")) {
			return new Response("Frame_31_5", { status: 200 });
		}
		if (url.endsWith("/api/services/ha_inkposter/upload_image_data")) {
			return new Response("[]", { status: 200 });
		}
		return new Response("not found", { status: 404 });
	});

	const target = await createTarget("inkposter", true);
	expect(target.size).toEqual({ width: 2560, height: 1440 });

	const details = await target.show(await samplePng());
	expect(details).toEqual({
		entityId: "media_player.living_room_inkposter_display",
		resize: {
			originalSize: "80x60",
			targetSize: "2560x1440",
			frameModel: "Frame_31_5",
			rotate: 0,
		},
	});

	expect(calls).toHaveLength(3);
	expect(calls[0]).toEqual({
		url: "http://ha.local:8123/api/states/media_player.living_room_inkposter_display",
		method: "GET",
		body: undefined,
	});
	expect(calls[1].url).toBe("http://ha.local:8123/api/template");
	expect(calls[2].url).toBe(
		"http://ha.local:8123/api/services/ha_inkposter/upload_image_data",
	);
	expect(calls[2].body?.entity_id).toBe(
		"media_player.living_room_inkposter_display",
	);
	expect(typeof calls[2].body?.image_data).toBe("string");
	expect("rotate" in (calls[2].body ?? {})).toBe(false);
});

test("inkposter with explicit INKPOSTER_ROTATE rotates locally and overrides HA rotation to 0", async () => {
	setEnv({
		HA_URL: "http://ha.local:8123",
		HA_TOKEN: "secret-token",
		INKPOSTER_ENTITY: "media_player.living_room_inkposter_display",
		INKPOSTER_FRAME_MODEL: "Frame_31_5",
		INKPOSTER_ROTATE: "180",
	});

	const calls: Array<{ url: string; body?: Record<string, unknown> }> = [];
	mockFetch(async (url, init) => {
		const body = init?.body
			? (JSON.parse(String(init.body)) as Record<string, unknown>)
			: undefined;
		calls.push({ url, body });
		return new Response("[]", { status: 200 });
	});

	const target = await createTarget("inkposter", true);
	expect(target.size).toEqual({ width: 2560, height: 1440 });

	const details = await target.show(await samplePng());
	expect(details).toEqual({
		entityId: "media_player.living_room_inkposter_display",
		resize: {
			originalSize: "80x60",
			targetSize: "2560x1440",
			frameModel: "Frame_31_5",
			rotate: 180,
		},
	});

	// No /api/template call needed when INKPOSTER_FRAME_MODEL is explicitly set.
	expect(calls).toHaveLength(2);
	expect(calls[1].body?.rotate).toBe("0");
});

test("inkposter uploads raw bytes when frame model cannot be detected", async () => {
	setEnv({
		HA_URL: "http://ha.local:8123",
		HA_TOKEN: "secret-token",
		INKPOSTER_ENTITY: "media_player.living_room_inkposter_display",
		INKPOSTER_ROTATE: "90",
	});

	const calls: Array<{ url: string; body?: Record<string, unknown> }> = [];
	mockFetch(async (url, init) => {
		const body = init?.body
			? (JSON.parse(String(init.body)) as Record<string, unknown>)
			: undefined;
		calls.push({ url, body });
		if (url.endsWith("/api/template")) {
			return new Response("None", { status: 200 });
		}
		return new Response("[]", { status: 200 });
	});

	const target = await createTarget("inkposter", true);
	expect(target.size).toBeUndefined();

	const raw = new Uint8Array([1, 2, 3, 4]);
	const details = await target.show(raw);
	expect(details).toEqual({
		entityId: "media_player.living_room_inkposter_display",
		rotate: 90,
	});
	expect(calls[2].body).toEqual({
		entity_id: "media_player.living_room_inkposter_display",
		image_data: Buffer.from(raw).toString("base64"),
		rotate: "90",
	});
});

test("inkposter fails fast when entity does not exist in HA", async () => {
	setEnv({
		HA_URL: "http://ha.local:8123",
		HA_TOKEN: "secret-token",
		INKPOSTER_ENTITY: "media_player.missing",
	});
	mockFetch(async () => new Response("Entity not found.", { status: 404 }));

	await expect(createTarget("inkposter", true)).rejects.toThrow("HTTP 404");
});
