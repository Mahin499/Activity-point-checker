import { getGroqStatus } from "@/lib/groq-manager";
import { getEventCheckerGroqStatus } from "@/lib/event-checker-groq";
import { failure, Problem, session } from "@/lib/server";

export async function GET(req: Request) {
  try {
    const { db } = await session(req);
    if ((await db.role()) !== "admin") {
      throw new Problem("Administrator access required.", 403);
    }
    return Response.json(
      {
        ...getGroqStatus(),
        eventChecker: getEventCheckerGroqStatus(),
      },
      {
        headers: { "Cache-Control": "private, no-store" },
      },
    );
  } catch (error) {
    return failure(error);
  }
}
