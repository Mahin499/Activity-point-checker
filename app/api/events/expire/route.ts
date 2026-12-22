import { admin } from "@/lib/appwrite-server";
import { PointUpDB } from "@/lib/pointup-db";

export const maxDuration = 60;

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || req.headers.get("authorization") !== "Bearer " + secret)
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  const db = new PointUpDB(admin().tables, "events-cron");
  return Response.json({ expired: await db.expireEvents() });
}
