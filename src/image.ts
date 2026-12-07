// The image pipeline shared by every target: trim drawn borders, rotate, cover-fit
// to the panel's native resolution, encode as JPEG.

import {
	compressJpeg,
	Orientation,
	ResizeFit,
	Transformer,
} from "@napi-rs/image";
import { logStatus } from "./utils";

export type FrameResolution = {
	width: number;
	height: number;
};

export type RotationAngle = 0 | 90 | 180 | 270;

export type ResizeResult = {
	resizedBytes: Uint8Array;
	mediaType: string;
	originalWidth: number;
	originalHeight: number;
	targetWidth: number;
	targetHeight: number;
};

export function parseRotation(
	value: string | undefined,
	envName: string,
): RotationAngle {
	if (!value) return 0;
	const num = parseInt(value.trim(), 10);
	if (num === 0 || num === 90 || num === 180 || num === 270) return num;
	throw new Error(
		`Invalid ${envName}: "${value}". Valid values: 0, 90, 180, 270`,
	);
}

function rotationAngleToOrientation(
	angle: RotationAngle,
): Orientation | undefined {
	switch (angle) {
		case 0:
			return undefined; // No rotation
		case 90:
			return Orientation.Rotate90Cw;
		case 180:
			return Orientation.Rotate180;
		case 270:
			return Orientation.Rotate270Cw;
	}
}

/** Is this line of pixels a flat near-white or near-black band (std of every channel < 4)? */
function isFlatBand(px: Uint8Array, offset: number, stride: number, n: number) {
	const means: number[] = [];
	for (let c = 0; c < 3; c++) {
		let sum = 0;
		let sumSq = 0;
		for (let i = 0; i < n; i++) {
			const v = px[offset + i * stride + c];
			sum += v;
			sumSq += v * v;
		}
		const mean = sum / n;
		if (sumSq / n - mean * mean > 16) return false;
		means.push(mean);
	}
	return means.every((m) => m > 235) || means.every((m) => m < 20);
}

/**
 * The image minus any flat white/black bands along its edges (a mat or letterbox the
 * image model drew), at most 10% per side.
 */
export function trimFlatBorder(px: Uint8Array, width: number, height: number) {
	const ch = px.length / (width * height); // 3 (RGB) or 4 (RGBA)
	const row = (y: number) => isFlatBand(px, y * width * ch, ch, width);
	const col = (x: number) => isFlatBand(px, x * ch, width * ch, height);
	let top = 0;
	let bottom = height;
	let left = 0;
	let right = width;
	while (top < height * 0.1 && row(top)) top++;
	while (bottom > height * 0.9 && row(bottom - 1)) bottom--;
	while (left < width * 0.1 && col(left)) left++;
	while (right > width * 0.9 && col(right - 1)) right--;
	return { x: left, y: top, width: right - left, height: bottom - top };
}

/**
 * Rotate, then resize with cover fit (fills the panel, cropping if needed) to
 * exactly the panel's native resolution, and encode as JPEG.
 *
 * @param resolution - The panel's native resolution
 * @param rotate - Rotation in degrees (0, 90, 180, 270), applied before resizing.
 */
export async function resizeCover(
	imageBytes: Uint8Array,
	resolution: FrameResolution,
	rotate: RotationAngle = 0,
): Promise<ResizeResult> {
	// Get original image metadata
	const transformer = new Transformer(imageBytes);
	const metadata = await transformer.metadata();
	const originalWidth = metadata.width ?? 0;
	const originalHeight = metadata.height ?? 0;

	const rotateMsg = rotate !== 0 ? `, rotate ${rotate}°` : "";
	logStatus(
		`RESIZE: ${originalWidth}x${originalHeight} -> ` +
			`${resolution.width}x${resolution.height}${rotateMsg}`,
	);

	const box = trimFlatBorder(
		await transformer.rawPixels(),
		originalWidth,
		originalHeight,
	);
	if (box.width < originalWidth || box.height < originalHeight) {
		logStatus(
			`RESIZE: trimming flat border to ${box.width}x${box.height}+${box.x}+${box.y}`,
		);
		imageBytes = await new Transformer(imageBytes)
			.crop(box.x, box.y, box.width, box.height)
			.png();
	}

	// Build the @napi-rs/image pipeline:
	// 1. Apply rotation if specified
	// 2. Resize with cover fit
	// 3. Convert to JPEG with mozjpeg compression
	let pipeline = new Transformer(imageBytes);

	// Apply rotation if specified
	const orientation = rotationAngleToOrientation(rotate);
	if (orientation) {
		pipeline = pipeline.rotate(orientation);
	}

	// Resize with cover fit and encode to JPEG
	const jpegBuffer = await pipeline
		.resize({
			width: resolution.width,
			height: resolution.height,
			fit: ResizeFit.Cover,
		})
		.jpeg(100);

	// Apply mozjpeg compression for better file size
	const resizedBuffer = await compressJpeg(jpegBuffer, {
		quality: 95,
		optimizeScans: true,
	});

	logStatus(`RESIZE: done (${resizedBuffer.byteLength} bytes, image/jpeg)`);

	return {
		resizedBytes: new Uint8Array(resizedBuffer),
		mediaType: "image/jpeg",
		originalWidth,
		originalHeight,
		targetWidth: resolution.width,
		targetHeight: resolution.height,
	};
}
