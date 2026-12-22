import { z } from "zod";
import {
  buildStudentNptelReminders,
  nptelTrackingStatuses,
} from "@/lib/nptel";
import {
  dismissStudentReminders,
  readDismissedReminders,
  readNptelCatalog,
  readStudentBookmarks,
  readStudentTracking,
  setStudentBookmark,
  updateStudentTracking,
} from "@/lib/nptel-store";
import { failure, Problem, session } from "@/lib/server";

const trackAction = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("bookmark"),
    courseId: z.string().regex(/^[a-z0-9_]{3,60}$/),
    saved: z.boolean(),
  }),
  z.object({
    action: z.literal("track"),
    courseId: z.string().regex(/^[a-z0-9_]{3,60}$/),
    status: z.enum(nptelTrackingStatuses).or(z.literal("")),
    certificateEntryId: z.string().uuid().optional(),
  }),
  z.object({
    action: z.literal("dismiss_reminder"),
    ids: z.array(z.string().min(1).max(120)).min(1).max(100),
  }),
]);

export async function POST(req: Request) {
  try {
    const { db } = await session(req, "student", { activity: true });
    const parsed = trackAction.safeParse(await req.json());
    if (!parsed.success) {
      throw new Problem("Invalid course tracking request.");
    }
    const cmd = parsed.data;
    let bookmarks = await readStudentBookmarks(db);
    let tracking = await readStudentTracking(db);
    let dismissed = await readDismissedReminders(db);

    if (cmd.action === "bookmark") {
      bookmarks = await setStudentBookmark(db, cmd.courseId, cmd.saved);
    } else if (cmd.action === "track") {
      tracking = await updateStudentTracking(
        db,
        cmd.courseId,
        cmd.status,
        cmd.certificateEntryId,
      );
    } else if (cmd.action === "dismiss_reminder") {
      dismissed = new Set(await dismissStudentReminders(db, cmd.ids));
    }

    const catalog = await readNptelCatalog(db);
    const byId = new Map(catalog.map((c) => [c.id, c]));
    const reminders = buildStudentNptelReminders(byId, tracking, dismissed);

    return Response.json({ bookmarks, tracking, reminders });
  } catch (error) {
    return failure(error);
  }
}
