import { z } from "zod";
import { session, failure, Problem } from "@/lib/server";
import { decision } from "@/lib/review";
import { decide, portal, markSeen } from "@/lib/sfa-store";
export const maxDuration = 60;
export async function GET(req: Request) {
  try {
    const { db } = await session(req, "faculty");
    return Response.json(await portal(db), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (e) {
    return failure(e);
  }
}
export async function POST(req: Request) {
  try {
    const { db } = await session(req, "faculty", { activity: true });
    const result = decision
      .extend({ preview: z.boolean().optional() })
      .or(
        z.strictObject({
          action: z.literal("seen"),
          ids: z.array(z.uuid()).max(100),
        }),
      )
      .safeParse(await req.json());
    if (!result.success) throw new Problem("Invalid review action.");
    if (result.data.action === "seen") {
      await markSeen(db, result.data.ids);
      return Response.json({ ok: true });
    }
    if (result.data.preview && result.data.action !== "approve")
      throw new Problem("Invalid preview.");
    return Response.json(await decide(db, result.data, !!result.data.preview));
  } catch (e) {
    return failure(e);
  }
}
