import { z } from "zod";
import { session, failure, Problem } from "@/lib/server";
export async function POST(req: Request) {
  try {
    const { db } = await session(req);
    const input = z
      .object({ ids: z.array(z.uuid()).min(1).max(1000) })
      .safeParse(await req.json());
    if (!input.success) throw new Problem("Invalid notification selection.");
    await db.markRead(input.data.ids);
    return Response.json({ ok: true });
  } catch (error) {
    return failure(error);
  }
}
