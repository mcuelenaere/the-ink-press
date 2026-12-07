import { expect, test } from "bun:test";
import { trimFlatBorder } from "./image";

test("flat white bands drawn around an image are trimmed, painted sky is not", () => {
	const [w, h] = [40, 30];
	const px = new Uint8Array(w * h * 4).fill(255);
	for (let y = 3; y < h - 2; y++) {
		for (let x = 0; x < w; x++) {
			px.fill((x * 37 + y * 11) % 256, (y * w + x) * 4, (y * w + x) * 4 + 3);
		}
	}
	expect(trimFlatBorder(px, w, h)).toEqual({
		x: 0,
		y: 3,
		width: w,
		height: h - 5,
	});
	const noisy = px.map((v, i) => (i % 4 === 3 ? 255 : v - (i % 40)));
	expect(trimFlatBorder(noisy, w, h)).toEqual({
		x: 0,
		y: 0,
		width: w,
		height: h,
	});
});

test("border trim also handles RGB buffers", () => {
	const [w, h] = [20, 20];
	const px = new Uint8Array(w * h * 3).fill(255);
	for (let i = 0; i < w * 3 * (h - 4); i++) px[w * 3 * 2 + i] = (i * 7) % 256;
	expect(trimFlatBorder(px, w, h)).toEqual({
		x: 0,
		y: 2,
		width: w,
		height: h - 4,
	});
});
