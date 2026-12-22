import { getGroqStatus } from "@/lib/groq-manager";
import { failure, Problem, session } from "@/lib/server";

export async function GET(req: Request) {
  try {
    const { db } = await session(req);
    if ((await db.role()) !== "admin") {
      throw new Problem("Administrator access required.", 403);
    }
    return Response.json(getGroqStatus(), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    return failure(error);
  }
}
