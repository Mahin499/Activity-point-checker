import { readQR } from "./references";
export async function readPdf(
  buffer: Buffer,
  extract: boolean,
  onPosterPage?: (image: Buffer) => Promise<void>,
) {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = getDocument({
    data: new Uint8Array(buffer),
    maxImageSize: 25000000,
    stopAtErrors: true,
    verbosity: 0,
  });
  const images: string[] = [],
    references: string[] = [];
  let text = "";
  try {
    const doc = await task.promise;
    if (doc.numPages > 12 || !doc.numPages)
      throw new RangeError("Choose 1 to 12 pages.");
    if (extract)
      for (let i = 1; i <= doc.numPages; i++) {
        const page = await doc.getPage(i);
        const embedded = (await page.getTextContent()).items
          .map((x) => ("str" in x ? x.str : ""))
          .join(" ")
          .trim();
        if (onPosterPage || embedded.length > 100) text += embedded + "\n";
        const annotations = await page.getAnnotations();
        for (const a of annotations)
          if (typeof a.url === "string") references.push(a.url);
        {
          if (!onPosterPage && embedded.length <= 100 && images.length === 3)
            throw new RangeError(
              "Use on-device OCR for more than three image pages.",
            );
          const { createCanvas } = await import("@napi-rs/canvas");
          const base = page.getViewport({ scale: 1 });
          const viewport = page.getViewport({
            scale: 1600 / Math.max(base.width, base.height),
          });
          const canvas = createCanvas(
            Math.ceil(viewport.width),
            Math.ceil(viewport.height),
          );
          await page.render({
            canvas: canvas as unknown as HTMLCanvasElement,
            canvasContext: canvas.getContext(
              "2d",
            ) as unknown as CanvasRenderingContext2D,
            viewport,
          }).promise;
          const image = canvas.toBuffer("image/jpeg", 85);
          if (onPosterPage) {
            await onPosterPage(image);
            if (images.length < 3) images.push(image.toString("base64"));
          } else {
            const qr = await readQR(image);
            if (qr) references.push(qr);
            if (embedded.length <= 100) images.push(image.toString("base64"));
          }
        }
        page.cleanup();
      }
    return { images, references, text: text.slice(0, 14000) };
  } finally {
    await task.destroy();
  }
}
