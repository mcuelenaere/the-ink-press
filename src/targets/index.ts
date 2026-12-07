// Where a finished image goes: one module per kind of display.

import { createBloomin8Target } from "./bloomin8";
import { createInkposterTarget } from "./inkposter";
import type { Target } from "./target";

export { type Target, wallSize } from "./target";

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
