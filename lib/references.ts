import jsQR from "jsqr";
import sharp from "sharp";

// Decode the pixels directly. Document-provided addresses are never fetched.
export async function readQR(image: Buffer) {
  const { data, info } = await sharp(image, { limitInputPixels: 25000000 })
    .rotate()
    .resize({
      width: 1900,
      height: 1900,
      fit: "inside",
      withoutEnlargement: true,
    })
    .toColourspace("srgb")
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const qr = jsQR(
    new Uint8ClampedArray(data.buffer, data.byteOffset, data.byteLength),
    info.width,
    info.height,
  );
  return qr?.data?.trim().slice(0, 500) || "";
}

export function documentReferences(
  text: string,
  decoded: string[],
  printed: string,
) {
  const links = text.match(/https?:\/\/[^\s<>"']+/gi) || [];
  return [
    ...new Set(
      [...decoded, printed, ...links]
        .map((s) => s.trim().replace(/[.,;]+$/, ""))
        .filter((s) => s && s.length <= 500),
    ),
  ].slice(0, 12);
}
