// Inkposter e-ink frame, driven through Home Assistant's `ha_inkposter`
// integration (https://github.com/mcuelenaere/ha-inkposter).

import { type FrameResolution, parseRotation, resizeCover } from "../image";
import { getRequiredEnv, logStatus } from "../utils";
import { getHomeAssistant, type HomeAssistant, haRequest } from "./ha";
import { notConnected, type Target, wallSize } from "./target";

const DOMAIN = "ha_inkposter";

export type FrameModel = "Frame_13_3" | "Frame_28_5" | "Frame_31_5";

// Frame resolutions (from Inkposter product specs)
const FRAME_RESOLUTIONS: Record<FrameModel, FrameResolution> = {
	Frame_13_3: { width: 1200, height: 1600 }, // 13.3" portrait
	Frame_28_5: { width: 2160, height: 3060 }, // 28.5" portrait
	Frame_31_5: { width: 2560, height: 1440 }, // 31.5" landscape
};

function tryParseFrameModel(value: string): FrameModel | undefined {
	const normalized = value.trim();
	if (normalized === "Frame_13_3" || normalized === "13.3") return "Frame_13_3";
	if (normalized === "Frame_28_5" || normalized === "28.5") return "Frame_28_5";
	if (normalized === "Frame_31_5" || normalized === "31.5") return "Frame_31_5";
	return undefined;
}

export function parseFrameModel(value: string): FrameModel {
	const model = tryParseFrameModel(value);
	if (model) return model;
	throw new Error(
		`Invalid INKPOSTER_FRAME_MODEL: "${value}". ` +
			`Valid values: Frame_13_3, Frame_28_5, Frame_31_5 (or 13.3, 28.5, 31.5)`,
	);
}

export function getFrameResolution(model: FrameModel): FrameResolution {
	return FRAME_RESOLUTIONS[model];
}

async function detectFrameModel(
	ha: HomeAssistant,
	entityId: string,
): Promise<FrameModel | undefined> {
	try {
		const res = await haRequest(ha, "/api/template", {
			template: `{{ device_attr(${JSON.stringify(entityId)}, 'model') }}`,
		});
		const text = (await res.text()).trim();
		return tryParseFrameModel(text);
	} catch (err) {
		logStatus(
			`INKPOSTER: could not detect frame model from Home Assistant (${err})`,
		);
		return undefined;
	}
}

export async function createInkposterTarget(connect: boolean): Promise<Target> {
	const modelEnv = process.env.INKPOSTER_FRAME_MODEL?.trim();
	let frameModel = modelEnv ? parseFrameModel(modelEnv) : undefined;
	const hasExplicitRotate = Boolean(process.env.INKPOSTER_ROTATE?.trim());
	const rotate = parseRotation(
		process.env.INKPOSTER_ROTATE,
		"INKPOSTER_ROTATE",
	);

	if (!connect) {
		const size = frameModel
			? wallSize(getFrameResolution(frameModel), rotate)
			: undefined;
		return { size, show: notConnected("inkposter") };
	}

	const ha = getHomeAssistant();
	const entityId = getRequiredEnv("INKPOSTER_ENTITY");

	// Fail fast on a bad URL, token, or entity ID before anything is generated.
	await haRequest(ha, `/api/states/${encodeURIComponent(entityId)}`);

	if (!frameModel) {
		frameModel = await detectFrameModel(ha, entityId);
		if (frameModel) {
			logStatus(
				`INKPOSTER: detected frame model ${frameModel} for ${entityId}`,
			);
		}
	}

	const native = frameModel ? getFrameResolution(frameModel) : undefined;
	const size = native ? wallSize(native, rotate) : undefined;

	return {
		size,
		async show(image) {
			if (native) {
				const resize = await resizeCover(image, native, rotate);
				const payload: Record<string, unknown> = {
					entity_id: entityId,
					image_data: Buffer.from(resize.resizedBytes).toString("base64"),
				};
				// Rotation was already applied locally; override HA's frame option so
				// ha_inkposter does not rotate the image a second time.
				if (hasExplicitRotate) payload.rotate = "0";

				logStatus(
					`INKPOSTER: uploading ${resize.resizedBytes.byteLength} bytes to ${entityId}`,
				);
				await haRequest(
					ha,
					`/api/services/${DOMAIN}/upload_image_data`,
					payload,
				);

				return {
					entityId,
					resize: {
						originalSize: `${resize.originalWidth}x${resize.originalHeight}`,
						targetSize: `${resize.targetWidth}x${resize.targetHeight}`,
						frameModel,
						rotate,
					},
				};
			}

			const payload: Record<string, unknown> = {
				entity_id: entityId,
				image_data: Buffer.from(image).toString("base64"),
			};
			if (hasExplicitRotate) payload.rotate = String(rotate);

			logStatus(
				`INKPOSTER: uploading ${image.byteLength} bytes to ${entityId}`,
			);
			await haRequest(ha, `/api/services/${DOMAIN}/upload_image_data`, payload);

			return {
				entityId,
				...(hasExplicitRotate ? { rotate } : {}),
			};
		},
	};
}
