import { createBloomin8Target } from "./bloomin8";
import {
	type FrameResolution,
	getFrameResolution,
	getInkposterConfig,
	InkposterAuth,
	parseFrameModel,
	parseRotation,
	uploadAndPoll,
} from "./inkposter";

/** A display the finished image can be sent to. */
export type Target = {
	/** Size as seen on the wall (after rotation); drives the painting's aspect ratio. */
	size?: FrameResolution;
	/** Deliver the image; returns details for the run manifest. */
	show(image: Uint8Array): Promise<Record<string, unknown>>;
};

type TargetFactory = (connect: boolean) => Promise<Target>;

const TARGETS: Record<string, TargetFactory> = {
	inkposter: createInkposterTarget,
	bloomin8: createBloomin8Target,
};

export const TARGET_NAMES = Object.keys(TARGETS);

/**
 * `connect` is only true with --upload: credentials are checked up front, before
 * any money is spent on generation, and dry runs need none.
 */
export function createTarget(name: string, connect: boolean): Promise<Target> {
	const factory = TARGETS[name];
	if (!factory) {
		throw new Error(
			`Unknown target "${name}". Valid targets: ${TARGET_NAMES.join(", ")}`,
		);
	}
	return factory(connect);
}

export function wallSize(
	native: FrameResolution,
	rotate: number,
): FrameResolution {
	return rotate % 180 === 0
		? native
		: { width: native.height, height: native.width };
}

export function notConnected(name: string) {
	return async (): Promise<never> => {
		throw new Error(`Target "${name}" was created without --upload`);
	};
}

async function createInkposterTarget(connect: boolean): Promise<Target> {
	const model = process.env.INKPOSTER_FRAME_MODEL;
	const rotate = parseRotation(process.env.INKPOSTER_ROTATE);
	const size = model
		? wallSize(getFrameResolution(parseFrameModel(model)), rotate)
		: undefined;
	if (!connect) return { size, show: notConnected("inkposter") };

	const auth = await InkposterAuth.create(getInkposterConfig());
	return {
		size,
		async show(image) {
			const result = await uploadAndPoll(auth, image);
			return {
				queueId: result.convertResponse.queueId,
				resize: {
					originalSize: `${result.resize.originalWidth}x${result.resize.originalHeight}`,
					targetSize: `${result.resize.targetWidth}x${result.resize.targetHeight}`,
					frameModel: auth.config.frameModel,
				},
				poll: {
					attempts: result.poll.attempts,
					elapsedMs: result.poll.elapsedMs,
					finalStatus: result.poll.finalResponse.status,
					finalMessage: result.poll.finalResponse.message ?? null,
					finalItem: result.poll.finalResponse.item ?? null,
				},
			};
		},
	};
}
