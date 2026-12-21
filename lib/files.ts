import { client, request } from "./browser";
import type { Attachment } from "./model";

export async function upload(uid: string, file: File): Promise<Attachment> {
  if (
    !["image/jpeg", "image/png", "application/pdf"].includes(file.type) ||
    !file.size ||
    file.size > 6291456
  )
    throw Error("Choose a JPEG, PNG or PDF up to 6 MB.");
  const data = await file.arrayBuffer();
  const hash = Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", data)),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
  if (file.type === "application/pdf")
    await (await import("./ocr")).pdfPages(file);
  else {
    const bmp = await createImageBitmap(file);
    const size = bmp.width * bmp.height;
    bmp.close();
    if (size > 25000000) throw Error("Choose an image up to 25 MP.");
  }
  const id = crypto.randomUUID();
  const { data: uploaded, error } = await client()
    .storage.from("certificates")
    .upload(uid + "/" + id, file);
  if (error || !uploaded || uploaded.key !== uid + "/" + id)
    throw Error("Upload failed. Please retry.");
  return {
    id,
    hash,
    type: file.type as Attachment["type"],
    name: file.name.slice(-200),
    url: uploaded.url || undefined,
  };
}

export async function removeFile(id: string) {
  await request("discard", { id });
}

export async function fileUrl(uid: string, id: string) {
  const blob = await fileBlob(uid, id);
  return URL.createObjectURL(blob);
}

export async function fileBlob(uid: string, id: string) {
  const { data, error } = await client()
    .storage.from("certificates")
    .download(uid + "/" + id);
  if (error || !data) throw Error(error?.message || "Download failed.");
  return data;
}

export function download(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
