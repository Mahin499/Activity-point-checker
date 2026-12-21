import { mkdirSync, copyFileSync, readdirSync } from "node:fs";
const dir = "public/ocr/";
mkdirSync(dir, { recursive: true });
const copy = (src, name) => copyFileSync("node_modules/" + src, dir + name);
copy("pdfjs-dist/legacy/build/pdf.worker.min.mjs", "pdf.worker.min.mjs");
copy("tesseract.js/dist/worker.min.js", "worker.min.js");
copy(
  "@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz",
  "eng.traineddata.gz",
);
for (const file of readdirSync("node_modules/tesseract.js-core").filter((f) =>
  f.endsWith("-lstm.wasm.js"),
))
  copy("tesseract.js-core/" + file, file);
