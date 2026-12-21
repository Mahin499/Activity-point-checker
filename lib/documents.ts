import "server-only";
import { createHash } from "node:crypto";
import sharp from "sharp";
import {bucketId} from "./config";
import { Problem, ownedFile, type DB } from "./server";
import { readQR } from "./references";
import { readPdf } from "./pdf";

export async function readDocument(
  db: DB,
  uid: string,
  id: string,
  extract = false,
) {
  if(db.uid!==uid)throw new Problem("Private document.",403);
  const {storage,file}=await ownedFile(uid,id);
  if(!file.sizeOriginal||file.sizeOriginal>6291456)throw new Problem("Missing or oversized document. Limit 6 MB.");
  const buffer=Buffer.from(await storage.getFileDownload({bucketId,fileId:id}));
  if(!buffer.length||buffer.length>6291456)throw new Problem("Invalid file size.");
  const detectedType=buffer.subarray(0,5).toString()==="%PDF-"?"application/pdf":buffer.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))?"image/png":"image/jpeg";
  let text = "",
    images: string[] = [],
    references: string[] = [];
  try {
    if (
      detectedType === "application/pdf" &&
      buffer.subarray(0, 5).toString() === "%PDF-"
    ) {
      const doc = await readPdf(buffer, extract);
      text = doc.text;
      images = doc.images;
      references = doc.references;
    } else {
      const image = sharp(buffer, { limitInputPixels: 25000000 });
      const meta = await image.metadata();
      if (
        !["png", "jpeg"].includes(meta.format || "") ||
        detectedType !== "image/" + meta.format
      )
        throw Error();
      const payload = await image
        .rotate()
        .resize(1700, 1700, { fit: "inside", withoutEnlargement: true })
        .jpeg({ quality: 85 })
        .toBuffer();
      if (extract) {
        images.push(payload.toString("base64"));
        const qr = await readQR(buffer);
        if (qr) references.push(qr);
      }
    }
  } catch (e) {
    throw new Problem(
      "Use a valid JPEG, PNG (up to 25 MP) or unlocked PDF (1–12 pages). " +
        (e instanceof RangeError ? e.message : ""),
    );
  }
  return {
    hash: createHash("sha256").update(buffer).digest("hex"),
    type: detectedType,
    images,
    references,
    text,
  };
}
