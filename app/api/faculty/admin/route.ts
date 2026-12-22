import { Query } from "node-appwrite";
import { admin } from "@/lib/appwrite-server";
import { session, Problem, failure } from "@/lib/server";
import { databaseId } from "@/lib/config";
import {
  decisionSchema,
  reviewApplication,
  type Application,
} from "@/lib/faculty-registration";

export async function GET(req: Request) {
  try {
    await session(req, "faculty_admin");
    const { tables } = admin();
    const pending: Application[] = [];
    let cursor = "";
    do {
      const { rows } = await tables.listRows({
        databaseId,
        tableId: "faculty_applications",
        queries: [
          Query.limit(100),
          ...(cursor ? [Query.cursorAfter(cursor)] : []),
        ],
        total: false,
      });
      for (const row of rows) {
        const application: Application = JSON.parse(row.payload);
        if (application.status === "Pending") pending.push(application);
      }
      cursor = rows.length === 100 ? rows[rows.length - 1].$id : "";
    } while (cursor);
    return Response.json(pending, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (e) {
    return failure(e);
  }
}
export async function POST(req: Request) {
  try {
    const { db, email } = await session(req, "faculty_admin", { activity: true });
    const result = decisionSchema.safeParse(await req.json());
    if (!result.success) throw new Problem(result.error.issues[0].message);
    const input = result.data;
    if (input.uid === db.uid)
      throw new Problem(
        "An administrator cannot review their own account.",
        403,
      );
    const identity =
      input.action === "approve"
        ? await admin().users.get({ userId: input.uid })
        : undefined;
    return Response.json({
      status: await reviewApplication(db, email, input, identity),
    });
  } catch (e) {
    return failure(e);
  }
}
