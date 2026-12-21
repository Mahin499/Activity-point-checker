import { admin } from "@/lib/appwrite-server";
import { z } from "zod";
import { session, failure, Problem } from "@/lib/server";
import { connection, connect } from "@/lib/sfa-store";
export async function GET(req: Request) {
  try {
    const { db } = await session(req);
    return Response.json(await connection(db), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (e) {
    return failure(e);
  }
}
export async function POST(req: Request) {
  try {
    const { db } = await session(req);
    const result = z
      .strictObject({
        action: z.enum(["verify", "link"]),
        code: z.string().trim().min(1).max(64),
      })
      .safeParse(await req.json());
    if (!result.success) throw new Problem("Enter an SFA linking code.");
    return Response.json(
      await connect(
        db,
        result.data.code,
        result.data.action === "link",
        async (id, email) => {
          const user = await admin().users.get({ userId: id });
          if (!user.status || !user.emailVerification || user.email !== email)
            throw new Problem("Advisor account unavailable.", 403);
        },
      ),
    );
  } catch (e) {
    return failure(e);
  }
}
