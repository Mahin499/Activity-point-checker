import { getEnrichedCourseDetail } from "@/lib/nptel-service";
import { failure, Problem, session } from "@/lib/server";

export const maxDuration = 30;

export async function GET(req: Request) {
  try {
    const { db, uid } = await session(req);
    const id = new URL(req.url).searchParams.get("id")?.trim() || "";
    if (!/^[a-z0-9_]{3,60}$/i.test(id)) {
      throw new Problem("Invalid course identifier.");
    }
    const detail = await getEnrichedCourseDetail(db, uid, id.toLowerCase());
    return Response.json(detail, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    return failure(error);
  }
}
