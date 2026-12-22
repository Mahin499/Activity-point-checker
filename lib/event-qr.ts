import sharp from "sharp";
import jsQR from "jsqr";

// jsQR returns a single symbol. Blank its bounding box and repeat, including
// when a non-URL symbol would otherwise hide an adjacent registration code.
export async function posterQR(bytes: Buffer) {
  const urls = new Set<string>();
  const normalized = await sharp(bytes, { limitInputPixels: 25000000 })
    .autoOrient()
    .flatten({ background: "white" })
    .resize(3000, 3000, { fit: "inside", withoutEnlargement: true })
    .png()
    .toBuffer({ resolveWithObject: true });
  const image = sharp(normalized.data);
  async function scan(input: ReturnType<typeof sharp>) {
    const {
      data,
      info: { width, height },
    } = await input
      .toColourspace("srgb")
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const pixels = new Uint8ClampedArray(
      data.buffer,
      data.byteOffset,
      data.byteLength,
    );
    for (let count = 0; count < 8; count++) {
      const qr = jsQR(pixels, width, height, {
        inversionAttempts: "attemptBoth",
      });
      if (!qr) break;
      const value = qr.data.trim();
      if (/^(?:https?:|javascript:|data:|ftp:|file:)/i.test(value))
        urls.add(value);
      const {
        topLeftCorner,
        topRightCorner,
        bottomLeftCorner,
        bottomRightCorner,
      } = qr.location;
      const corners = [
        topLeftCorner,
        topRightCorner,
        bottomLeftCorner,
        bottomRightCorner,
      ];
      const xs = corners.map((p) => p.x),
        ys = corners.map((p) => p.y);
      const left = Math.max(0, Math.floor(Math.min(...xs))),
        right = Math.min(width, Math.ceil(Math.max(...xs)));
      for (
        let y = Math.max(0, Math.floor(Math.min(...ys)));
        y < Math.min(height, Math.ceil(Math.max(...ys)));
        y++
      )
        pixels.fill(255, 4 * (y * width + left), 4 * (y * width + right));
    }
  }
  await scan(
    image
      .clone()
      .resize(1600, 1600, { fit: "inside", withoutEnlargement: true }),
  );
  // Overlap quadrants so small symbols near the edges survive the crop.
  const { width: w, height: h } = normalized.info;
  if (w >= 100 && h >= 100) {
    const width = Math.ceil(w * 0.6),
      height = Math.ceil(h * 0.6);
    for (const left of [0, w - width])
      for (const top of [0, h - height]) {
        const crop = await image
          .clone()
          .extract({ left, top, width, height })
          .greyscale()
          .normalize()
          .resize(1100, 1100, { fit: "inside" })
          .png()
          .toBuffer();
        await scan(sharp(crop).rotate(90));
      }
  }
  return [...urls].slice(0, 12);
}

export async function printedLinks(images: string[]) {
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("eng", 1, {
    langPath: process.cwd() + "/public/ocr",
    cacheMethod: "none",
  });
  try {
    const text = [];
    for (const image of images)
      text.push(
        (await worker.recognize(Buffer.from(image, "base64"))).data.text,
      );
    return text.join("\n");
  } finally {
    await worker.terminate();
  }
}
