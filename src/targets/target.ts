import type { FrameResolution } from "../image";

/** A display the finished image can be sent to. */
export type Target = {
	/** Size as seen on the wall (after rotation); drives the painting's aspect ratio. */
	size?: FrameResolution;
	/** Deliver the image; returns details for the run manifest. */
	show(image: Uint8Array): Promise<Record<string, unknown>>;
};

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
