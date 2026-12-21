import { z } from "zod";
import { createHash } from "node:crypto";
import { session, failure, Problem, ownedFile } from "@/lib/server";
import { bucketId } from "@/lib/config";
import { userId } from "@/lib/review";
import { reviewFile } from "@/lib/sfa-store";
export async function GET(req: Request) {
  try {
    const { db } = await session(req, "faculty");
    const input = z
      .strictObject({
        studentId: userId,
        requestId: z.uuid(),
        fileId: z.uuid(),
      })
      .safeParse(Object.fromEntries(new URL(req.url).searchParams));
    if (!input.success) throw new Problem("Invalid document request.");
    const { studentId, requestId, fileId } = input.data;
    const attachment = await reviewFile(db, studentId, requestId, fileId);
    const { storage, file } = await ownedFile(studentId, fileId);
    if (file.sizeOriginal > 6291456) throw new Problem("Oversized document.");
    const bytes = await storage.getFileDownload({ bucketId, fileId });
    if (
      createHash("sha256").update(Buffer.from(bytes)).digest("hex") !==
      attachment.hash
    )
      throw new Problem("Evidence has changed.", 409);
    return new Response(new Blob([bytes]).stream(), {
      headers: {
        "Content-Type": attachment.type,
        "Cache-Control": "private, no-store",
        "Content-Disposition": "attachment",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    return failure(e);
  }
}
