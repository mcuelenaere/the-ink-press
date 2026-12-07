import { expect, test } from "bun:test";
import { closestAspectRatio } from "../ai";
import { createTarget, wallSize } from ".";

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
