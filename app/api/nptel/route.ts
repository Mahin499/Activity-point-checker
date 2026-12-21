import { getStudentNptelView } from "@/lib/nptel-service";
import { failure, session } from "@/lib/server";

export const maxDuration = 60;

export async function GET(req: Request) {
  try {
    const { db, uid } = await session(req);
    const url = new URL(req.url);
    const forceAi = url.searchParams.get("ai") === "1";
    const data = await getStudentNptelView(db, uid, { forceAi });
    return Response.json(data, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    return failure(error);
  }
}
