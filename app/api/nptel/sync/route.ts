import { admin } from "@/lib/appwrite-server";
import { PointUpDB } from "@/lib/pointup-db";
import { runNptelSync } from "@/lib/nptel-service";
import { failure, Problem, session } from "@/lib/server";

export const maxDuration = 60;

// Daily Vercel Cron trigger (protected by CRON_SECRET)
export async function GET(req: Request) {
  try {
    const secret = process.env.CRON_SECRET?.trim();
    const auth = req.headers.get("authorization") || "";
    if (!secret || auth !== `Bearer ${secret}`) {
      throw new Problem("Unauthorized cron invocation.", 401);
    }
    if (!process.env.APPWRITE_API_KEY) {
      throw new Problem("Appwrite server key required.", 503);
    }
    const db = new PointUpDB(admin().tables, "nptel-cron");
    const result = await runNptelSync(db);
    return Response.json(
      {
        ok: result.ok,
        sync: result.sync,
        count: result.courses.length,
        ...(result.error ? { error: result.error } : {}),
      },
      { status: result.ok || result.courses.length > 0 ? 200 : 503 },
    );
  } catch (error) {
    return failure(error);
  }
}

// Manual refresh initiated by an authenticated verified user
export async function POST(req: Request) {
  try {
    const { db, uid } = await session(req);
    await db.throttle("nptel_sync:" + uid, 6, 3600000);
    const result = await runNptelSync(db);
    if (!result.ok && result.courses.length === 0) {
      throw new Problem(
        result.error || "Unable to reach official NPTEL course listings right now.",
        503,
      );
    }
    return Response.json({
      ok: result.ok,
      sync: result.sync,
      count: result.courses.length,
      hasCachedData: result.courses.length > 0,
      ...(result.error ? { error: result.error } : {}),
    });
  } catch (error) {
    return failure(error);
  }
}
