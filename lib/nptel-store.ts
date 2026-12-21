import { createHash } from "node:crypto";
import {
  nptelCourseSchema,
  nptelSyncLogSchema,
  nptelTrackingRecordSchema,
  type NptelCourse,
  type NptelRecommendation,
  type NptelSyncLog,
  type NptelTrackingRecord,
} from "./nptel";
import { rowKey, type PointUpDB } from "./pointup-db";
import { today } from "./model";

const SHARD_SIZE = 75;
const CATALOG_META_ID = "catalog_meta";
const SYNC_LATEST_ID = "latest";

type CatalogMeta = {
  shards: number;
  count: number;
  semester: string;
  syncedAt: string;
};

type CachedRecommendations = {
  signature: string;
  generatedAt: string;
  recommendations: NptelRecommendation[];
};

export async function readNptelCatalog(db: PointUpDB): Promise<NptelCourse[]> {
  const meta = await db.read<CatalogMeta>("nptel_courses", CATALOG_META_ID);
  if (!meta || !meta.shards) return [];
  const shardPromises = Array.from({ length: meta.shards }, (_, i) =>
    db.read<NptelCourse[]>("nptel_courses", `catalog_${i}`),
  );
  const shardLists = await Promise.all(shardPromises);
  const out: NptelCourse[] = [];
  const seen = new Set<string>();
  for (const list of shardLists) {
    if (!Array.isArray(list)) continue;
    for (const raw of list) {
      const parsed = nptelCourseSchema.safeParse(raw);
      if (parsed.success && !seen.has(parsed.data.id)) {
        seen.add(parsed.data.id);
        out.push(parsed.data);
      }
    }
  }
  return out;
}

export async function readCourseDetailsMap(
  db: PointUpDB,
  courseIds: string[],
): Promise<Map<string, NptelCourse>> {
  const map = new Map<string, NptelCourse>();
  const unique = Array.from(new Set(courseIds)).slice(0, 40);
  const results = await Promise.all(
    unique.map((id) => db.read<NptelCourse>("nptel_courses", rowKey("detail", id))),
  );
  for (const item of results) {
    if (item) {
      const parsed = nptelCourseSchema.safeParse(item);
      if (parsed.success) map.set(parsed.data.id, parsed.data);
    }
  }
  return map;
}

export async function readCourseDetail(
  db: PointUpDB,
  courseId: string,
): Promise<NptelCourse | null> {
  const item = await db.read<NptelCourse>(
    "nptel_courses",
    rowKey("detail", courseId),
  );
  if (!item) return null;
  const parsed = nptelCourseSchema.safeParse(item);
  return parsed.success ? parsed.data : null;
}

export async function writeCourseDetail(
  db: PointUpDB,
  course: NptelCourse,
): Promise<void> {
  await db.put("nptel_courses", rowKey("detail", course.id), course);
}

export async function writeNptelCatalog(
  db: PointUpDB,
  courses: NptelCourse[],
  semester: string,
  syncedAt: string,
): Promise<void> {
  const deduped = new Map<string, NptelCourse>();
  for (const c of courses) {
    deduped.set(c.id, nptelCourseSchema.parse(c));
  }
  const cleanList = Array.from(deduped.values());
  const prevMeta = await db.read<CatalogMeta>("nptel_courses", CATALOG_META_ID);
  const shards = Math.max(1, Math.ceil(cleanList.length / SHARD_SIZE));

  for (let i = 0; i < shards; i++) {
    const slice = cleanList.slice(i * SHARD_SIZE, (i + 1) * SHARD_SIZE);
    await db.put("nptel_courses", `catalog_${i}`, slice);
  }
  if (prevMeta && prevMeta.shards > shards) {
    for (let i = shards; i < prevMeta.shards; i++) {
      await db.remove("nptel_courses", `catalog_${i}`).catch(() => {});
    }
  }
  await db.put("nptel_courses", CATALOG_META_ID, {
    shards,
    count: cleanList.length,
    semester,
    syncedAt,
  } satisfies CatalogMeta);
}

export async function readLatestSyncLog(
  db: PointUpDB,
): Promise<NptelSyncLog | null> {
  const raw = await db.read<NptelSyncLog>("nptel_sync_logs", SYNC_LATEST_ID);
  if (!raw) return null;
  const parsed = nptelSyncLogSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export async function writeSyncLog(
  db: PointUpDB,
  log: NptelSyncLog,
): Promise<void> {
  const clean = nptelSyncLogSchema.parse(log);
  await db.put("nptel_sync_logs", SYNC_LATEST_ID, clean);
  await db.put("nptel_sync_logs", rowKey("log", clean.syncedAt), clean);
}

export async function readStudentBookmarks(db: PointUpDB): Promise<string[]> {
  const stored = await db.read<{ ids: string[] }>("nptel_bookmarks", db.uid);
  return Array.isArray(stored?.ids) ? stored.ids : [];
}

export async function setStudentBookmark(
  db: PointUpDB,
  courseId: string,
  saved: boolean,
): Promise<string[]> {
  return db.atomic(async (tx) => {
    const current =
      (await tx.read<{ ids: string[] }>("nptel_bookmarks", tx.uid))?.ids || [];
    const next = saved
      ? Array.from(new Set([courseId, ...current]))
      : current.filter((x) => x !== courseId);
    await tx.put("nptel_bookmarks", tx.uid, {
      ids: next,
      updatedAt: new Date().toISOString(),
    });
    return next;
  });
}

export async function readStudentTracking(
  db: PointUpDB,
): Promise<NptelTrackingRecord[]> {
  const stored = await db.read<{ items: NptelTrackingRecord[] }>(
    "nptel_tracking",
    db.uid,
  );
  if (!Array.isArray(stored?.items)) return [];
  return stored.items
    .map((x) => nptelTrackingRecordSchema.safeParse(x))
    .filter((r) => r.success)
    .map((r) => r.data);
}

export async function updateStudentTracking(
  db: PointUpDB,
  courseId: string,
  status: NptelTrackingRecord["status"] | "",
  certificateEntryId?: string,
): Promise<NptelTrackingRecord[]> {
  return db.atomic(async (tx) => {
    const current =
      (await tx.read<{ items: NptelTrackingRecord[] }>("nptel_tracking", tx.uid))
        ?.items || [];
    const filtered = current.filter((x) => x.courseId !== courseId);
    const next = status
      ? [
          {
            courseId,
            status,
            studentReported: status !== "Certificate Uploaded",
            ...(certificateEntryId ? { certificateEntryId } : {}),
            updatedAt: new Date().toISOString(),
          },
          ...filtered,
        ]
      : filtered;
    await tx.put("nptel_tracking", tx.uid, {
      items: next,
      updatedAt: new Date().toISOString(),
    });
    return next;
  });
}

export async function readDismissedReminders(
  db: PointUpDB,
): Promise<Set<string>> {
  const stored = await db.read<{ dismissed: string[] }>(
    "nptel_reminders",
    db.uid,
  );
  return new Set(Array.isArray(stored?.dismissed) ? stored.dismissed : []);
}

export async function dismissStudentReminders(
  db: PointUpDB,
  ids: string[],
): Promise<string[]> {
  return db.atomic(async (tx) => {
    const current =
      (await tx.read<{ dismissed: string[] }>("nptel_reminders", tx.uid))
        ?.dismissed || [];
    const next = Array.from(new Set([...current, ...ids])).slice(-200);
    await tx.put("nptel_reminders", tx.uid, {
      dismissed: next,
      updatedAt: new Date().toISOString(),
    });
    return next;
  });
}

export function recommendationSignature(input: {
  branch: string;
  semester: number;
  remainingGroup3: number;
  remaining317: number;
  completedHash: string;
  syncedAt: string;
}) {
  return createHash("sha256")
    .update(JSON.stringify(["nptel-rec-v1", today(), input]))
    .digest("hex")
    .slice(0, 32);
}

export async function readStudentRecommendations(
  db: PointUpDB,
  signature: string,
): Promise<NptelRecommendation[] | null> {
  const cached = await db.read<CachedRecommendations>(
    "nptel_recommendations",
    db.uid,
  );
  if (!cached || cached.signature !== signature) return null;
  return Array.isArray(cached.recommendations) ? cached.recommendations : null;
}

export async function writeStudentRecommendations(
  db: PointUpDB,
  signature: string,
  recommendations: NptelRecommendation[],
): Promise<void> {
  await db.put("nptel_recommendations", db.uid, {
    signature,
    generatedAt: new Date().toISOString(),
    recommendations,
  } satisfies CachedRecommendations);
}
