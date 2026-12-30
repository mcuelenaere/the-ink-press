// BLOOMIN8 E-Ink Canvas, driven through Home Assistant's `bloomin8_eink_canvas`
// integration. The canvas sleeps on battery; Home Assistant can wake it.

import { parseRotation, resizeCover } from "../image";
import { getRequiredEnv, logStatus, sleep } from "../utils";
import { getHomeAssistant, haRequest } from "./ha";
import { notConnected, type Target, wallSize } from "./target";

const DOMAIN = "bloomin8_eink_canvas";
// Re-used every run so the canvas's storage doesn't fill up.
const FILENAME = "the-ink-press.jpg";

function parseResolution(value: string) {
	const match = /^(\d+)x(\d+)$/.exec(value.trim());
	if (!match) {
		throw new Error(
			`Invalid BLOOMIN8_RESOLUTION: "${value}" (expected e.g. 2160x3060)`,
		);
	}
	return { width: Number(match[1]), height: Number(match[2]) };
}

export async function createBloomin8Target(connect: boolean): Promise<Target> {
	const native = parseResolution(
		process.env.BLOOMIN8_RESOLUTION ?? "2160x3060",
	);
	const rotate = parseRotation(process.env.BLOOMIN8_ROTATE, "BLOOMIN8_ROTATE");
	const size = wallSize(native, rotate);
	if (!connect) return { size, show: notConnected("bloomin8") };

	const ha = getHomeAssistant();
	const entityId = getRequiredEnv("BLOOMIN8_ENTITY");
	const wakeEntityId = process.env.BLOOMIN8_WAKE_ENTITY;
	// Calibration knob: how long the canvas needs after a Bluetooth wake.
	const wakeSeconds = Number(process.env.BLOOMIN8_WAKE_SECONDS ?? 15);

	// Fail fast on a bad URL or token, before anything is generated.
	await haRequest(ha, "/api/");

	return {
		size,
		async show(image) {
			const resize = await resizeCover(image, native, rotate);

			if (wakeEntityId) {
				logStatus(`BLOOMIN8: waking via ${wakeEntityId} (${wakeSeconds}s)`);
				await haRequest(ha, "/api/services/button/press", {
					entity_id: wakeEntityId,
				});
				await sleep(wakeSeconds * 1000);
			}

			await haRequest(ha, `/api/services/${DOMAIN}/delete_image`, {
				entity_id: entityId,
				filename: FILENAME,
			}).catch(() => {}); // Not there yet on the first run.

			logStatus(`BLOOMIN8: uploading ${resize.resizedBytes.byteLength} bytes`);
			await haRequest(ha, `/api/services/${DOMAIN}/upload_image_data`, {
				entity_id: entityId,
				image_data: Buffer.from(resize.resizedBytes).toString("base64"),
				filename: FILENAME,
				show_now: true,
				process: false,
			});

			return {
				entityId,
				filename: FILENAME,
				resize: {
					originalSize: `${resize.originalWidth}x${resize.originalHeight}`,
					targetSize: `${resize.targetWidth}x${resize.targetHeight}`,
					rotate,
				},
			};
		},
	};
}
