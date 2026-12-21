import test from "node:test";
import assert from "node:assert/strict";
import { Permission, Role, Query } from "node-appwrite";
import { version } from "../lib/catalog";
import { assess } from "../lib/assessment";
import { classify } from "../lib/classifier";
import { scanResult } from "../lib/extraction";
import {
  calculateLedger,
  eligible,
  provisional,
} from "../lib/engine";
import {
  blank,
  command,
  empty,
  profileSchema,
  type Profile,
} from "../lib/model";
import { PointUpDB, rowKey } from "../lib/pointup-db";
import { bucketId, databaseId } from "../lib/config";
import { MemoryAppwrite, scanKey } from "./appwrite-memory";

test("Appwrite TablesDB, storage isolation, optimistic locking, ledger, and research cache work cleanly", async () => {
  const mem = new MemoryAppwrite();
  const [a, b] = [crypto.randomUUID(), crypto.randomUUID()];
  const tables = mem.tables("admin");
  const dbA = new PointUpDB(tables, a);
  const dbB = new PointUpDB(tables, b);

  // Legacy fields are stripped and admissionYear is derived from admission.
  const normalized = profileSchema.parse({
    name: "Student A",
    register: "KTU24CS001",
    college: "Original college",
    branch: "CSE",
    programme: "B.Tech",
    scheme: "2024",
    category: "Regular",
    admission: "2024-08-01",
    graduation: "2028-06-01",
    semester: 6,
    alerts: true,
    asiet: true,
    interests: "old",
    time: 2,
    admissionYear: 1997,
  });
  assert.deepEqual(normalized, {
    name: "Student A",
    register: "KTU24CS001",
    college: "Original college",
    branch: "CSE",
    programme: "B.Tech",
    scheme: "2024",
    category: "Regular",
    admission: "2024-08-01",
    graduation: "2028-06-01",
    semester: 6,
    alerts: true,
    admissionYear: 2024,
  });
  assert.equal(
    profileSchema.safeParse({ ...normalized, semester: 9 }).success,
    false,
  );

  // Anonymous clients cannot access Appwrite tables or private storage files.
  const anonTables = mem.tables("anon");
  await assert.rejects(
    anonTables.listRows({ databaseId, tableId: "students" }),
    /not authorized/i,
  );
  await assert.rejects(
    anonTables.getRow({ databaseId, tableId: "rules", rowId: "2.1" }),
    /not authorized/i,
  );

  // Rate limits reject exceeding attempts cleanly via PointUpDB.throttle.
  await dbA.throttle("limit-probe", 1, 60000);
  await assert.rejects(
    dbA.throttle("limit-probe", 1, 60000),
    /Too many attempts/i,
  );

  // Event research is shared and authoritative records cannot be downgraded by inferred ones.
  const digest = "b".repeat(64);
  const inferred = {
    level: "State" as const,
    status: "inferred" as const,
    searched: true,
    confidence: "moderate" as const,
    model: "openai/gpt-oss-120b",
    reason: "Fixture evidence",
    checkedAt: new Date().toISOString(),
    event: {
      name: "Sample Symposium",
      organizer: "Example",
      edition: "1.0",
      year: "2026",
    },
    sources: Array.from({ length: 6 }, (_, i) => ({
      url: "https://example.edu/sample/" + i,
      title: "Sample listing " + i,
      evidence: "Public listing excerpt",
    })),
  };
  assert.deepEqual(await dbA.remember(digest, inferred), inferred);
  assert.deepEqual(await dbB.research(digest), inferred);
  const official = {
    ...inferred,
    status: "authoritative" as const,
    level: "National" as const,
    confidence: "high" as const,
  };
  assert.deepEqual(await dbB.remember(digest, official), official);
  assert.deepEqual(await dbA.remember(digest, inferred), official);

  // Issuer credential verification checks exact hash, holder, and revocation.
  const reference = "https://issuer.example/check/ST-1";
  const fileDigest = "c".repeat(64);
  await dbA.put("issuers", rowKey(reference), {
    reference,
    issuer: "Test institute",
    holder: "Test student",
    title: "Internship",
    serial: "ST-1",
    activity_date: "2026-01-01",
    file_hash: "a".repeat(64),
    valid_until: new Date(Date.now() + 86400000).toISOString(),
    confirmed_at: new Date().toISOString(),
    revoked: false,
    source_record: "test fixture",
  });
  const baseScan = {
    certificateTitle: "Internship",
    issuer: "Test institute",
    outcome: "issued" as const,
    scopeProof: "",
    concerns: "",
    working: 0,
    months: 0,
    years: 0,
    year: "",
    size: 0,
    score: 0,
    title: "Internship",
    holder: "Test student",
    organizer: "Test institute",
    date: "2026-01-01",
    end: "",
    issued: "",
    code: "2.5",
    level: "",
    result: "Completed",
    rank: "",
    location: "",
    serial: "ST-1",
    identity: "",
    qr: "",
    hours: 0,
    days: 1,
    confidence: 0.9,
    evidence: "Participated in activity.",
    missing: "",
    uncertain: false,
    references: [reference],
    authority: "unconfirmed" as const,
  };
  const checkIssuer = async (hash: string, scan: typeof baseScan) => {
    for (const reference of scan.references) {
      const record = await dbA.read<{
        reference: string;
        issuer: string;
        holder: string;
        title: string;
        serial: string;
        activity_date: string;
        file_hash: string;
        valid_until: string;
        confirmed_at: string;
        revoked: boolean;
        source_record: string;
      }>("issuers", rowKey(reference));
      if (!record || record.reference !== reference || !record.source_record)
        continue;
      if (record.revoked) return "conflict";
      if (
        !(
          Date.parse(record.valid_until) > Date.now() &&
          Date.parse(record.confirmed_at) <= Date.now()
        )
      )
        continue;
      const norm = (s: string) => s.trim().toLowerCase();
      if (
        norm(record.holder) !== norm(scan.holder) ||
        norm(record.issuer) !== norm(scan.issuer) ||
        norm(record.title) !== norm(scan.title) ||
        record.serial !== scan.serial ||
        record.activity_date !== scan.date
      )
        return "conflict";
      if (record.file_hash === hash) return "confirmed";
    }
    return "unconfirmed";
  };
  assert.equal(await checkIssuer("a".repeat(64), baseScan), "confirmed");
  assert.equal(await checkIssuer("b".repeat(64), baseScan), "unconfirmed");
  assert.equal(
    await checkIssuer("a".repeat(64), { ...baseScan, holder: "Other student" }),
    "conflict",
  );
  assert.equal(
    await checkIssuer("a".repeat(64), { ...baseScan, references: [] }),
    "unconfirmed",
  );

  // Catalog seed in `pointup.rules` contains all 63 definitions.
  const seeded = await tables.listRows({
    databaseId,
    tableId: "rules",
    queries: [Query.limit(100)],
  });
  assert.equal(seeded.rows.length, 63);
  assert.ok(
    seeded.rows.every((r) => {
      const parsed = JSON.parse(String(r.payload)) as {
        version?: string;
        eligibility?: unknown;
      };
      return parsed.version === version && Array.isArray(parsed.eligibility);
    }),
  );

  // Private certificate storage enforces per-user read permissions.
  const fileId = crypto.randomUUID();
  const fileBytes = Buffer.from("synthetic-certificate");
  await mem.storage(a).createFile({
    bucketId,
    fileId,
    file: new File([new Uint8Array(fileBytes)], "cert.png", { type: "image/png" }),
    permissions: [Permission.read(Role.user(a))],
  });
  await assert.rejects(
    mem.storage(b).getFile({ bucketId, fileId }),
    /Unauthorized/i,
  );
  await assert.rejects(
    mem.storage("anon").getFileDownload({ bucketId, fileId }),
    /Unauthorized/i,
  );
  const downloaded = Buffer.from(
    await mem.storage(a).getFileDownload({ bucketId, fileId }),
  );
  assert.deepEqual(downloaded, fileBytes);

  // Student saves profile, checks scan job lifecycle, commits activities, and refreshes ledger.
  const profile: Profile = {
    name: "Student A",
    register: "KTU24CS001",
    college: "College",
    branch: "CSE",
    programme: "B.Tech",
    scheme: "2024",
    category: "Regular",
    admission: "2024-08-01",
    graduation: "2028-06-30",
    semester: 1,
    alerts: true,
    admissionYear: 2024,
  };
  await assert.rejects(
    dbA.commit({ ...empty, profile }, 9, {
      action: "profile",
      profile,
    } as never),
  );
  await dbA.commit({ ...empty, profile }, 0, [], {
    action: "profile",
    profile,
  });
  assert.equal((await dbA.load()).revision, 1);

  // Optimistic transaction conflict detection throws 409 Problem.
  await assert.rejects(
    dbA.commit({ ...empty, profile }, 0, [], {
      action: "profile",
      profile,
    }),
    /Records changed/i,
  );
  await assert.rejects(
    dbA.atomic(async (tx) => {
      await tx.read("students", a);
      await tables.upsertRow({
        databaseId,
        tableId: "students",
        rowId: a,
        data: {
          payload: JSON.stringify({
            profile,
            entries: [],
            plan: {},
            notices: [],
            revision: 99,
          }),
        },
        permissions: [],
      });
      await tx.put("students", a, {
        profile,
        entries: [],
        plan: {},
        notices: [],
        revision: 2,
      });
    }),
    /Records changed/i,
  );
  // Restore clean state after direct conflict simulation.
  await tables.upsertRow({
    databaseId,
    tableId: "students",
    rowId: a,
    data: {
      payload: JSON.stringify({
        profile,
        entries: [],
        plan: {},
        notices: [],
        revision: 1,
      }),
    },
    permissions: [],
  });

  // Scan job deduplication and retry behavior.
  const keyDigest = scanKey(fileDigest);
  await dbA.start(fileId, keyDigest);
  await assert.rejects(dbA.start(fileId, keyDigest), /Already checked/i);
  await dbA.finish(fileId, keyDigest);
  assert.equal(await dbA.job(keyDigest), null);
  await dbA.start(fileId, keyDigest);
  const extracted = {
    ...baseScan,
    certificateTitle: "Workshop",
    issuer: "Example",
    title: "Test workshop",
    holder: "Student A",
    organizer: "Example",
    date: "2026-01-09",
    code: "2.5",
    serial: "",
    references: [],
    evidence: "Participated in workshop.",
  };
  await dbA.finish(fileId, keyDigest, extracted);
  const completedJob = await dbA.job(keyDigest);
  assert.equal(completedJob?.cid, fileId);
  assert.equal((completedJob?.output as { title?: string })?.title, "Test workshop");
  await assert.rejects(dbA.start(fileId, keyDigest), /Already checked/i);

  // Only admins can publish or withdraw events.
  const opportunity = {
    id: crypto.randomUUID(),
    title: "Campus Summit",
    organizer: "Tech Cell",
    code: "2.5",
    points: 5,
    place: "Kochi",
    mode: "Offline" as const,
    fee: "Free",
    source: "https://example.edu/summit",
    link: "https://example.edu/summit/register",
    deadline: new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10),
    start: new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10),
    checked: new Date().toISOString().slice(0, 10),
    conditions: "Confirm student eligibility with the organizer.",
    list: "",
    hours: 8,
    district: "Ernakulam",
  };
  await assert.rejects(
    dbA.commit(await dbA.load(), 1, [], {
      action: "publish",
      event: opportunity,
    }),
    /Only publishers/i,
  );
  await dbB.put("roles", b, { role: "admin" });
  await dbB.commit(await dbB.load(), 0, [], {
    action: "publish",
    event: opportunity,
  });
  assert.equal((await dbA.load()).events.length, 1);

  // Saving an eligible claim writes student state, ledger row, and activity notice.
  const activityId = crypto.randomUUID();
  const saveCmd = command.parse({
    action: "save",
    claim: {
      ...blank(1),
      id: activityId,
      code: "2.5",
      title: "Test workshop",
      organizer: "Example",
      issuer: "Example",
      holder: "Student A",
      result: "Completed",
      outcome: "issued",
      days: 1,
      date: "2026-01-09",
      files: [
        {
          id: fileId,
          name: "workshop.png",
          hash: fileDigest,
          type: "image/png",
        },
      ],
    },
  });
  assert.equal(saveCmd.action, "save");
  const entry = assess(saveCmd.claim, [extracted], [opportunity]);
  const ledger = calculateLedger(profile, [entry]);
  assert.equal(ledger.rows[0].points, 5);
  assert.equal(ledger.rows[0].status, eligible);

  const s1 = await dbA.load();
  await dbA.commit({ ...s1, entries: [entry] }, s1.revision, ledger.rows, {
    ...saveCmd,
    claim: entry,
  });
  const storedLedger = mem.readRaw<{
    revision: number;
    rows: Array<{ id: string; points: number; provisional: number; status: string }>;
  }>("ledger", a);
  assert.equal(storedLedger?.rows[0].points, 5);
  const s2 = await dbA.load();
  assert.equal(s2.notices.length, 1);
  assert.equal(s2.notices[0].seen, false);
  await dbA.markRead([s2.notices[0].id]);
  assert.equal((await dbA.load()).notices[0].seen, true);
  assert.equal((await dbB.load()).notices.length, 0);

  // Reassessment atomically updates scans, students, and ledger (provisional conversion case).
  const refreshedResearch = {
    ...inferred,
    event: {
      name: "IEEE Tech Sprint",
      organizer: "IEEE Student Branch",
      edition: "",
      year: "2026",
    },
  };
  const refreshedScan = scanResult.parse({
    ...(await classify(
      {
        ...extracted,
        code: "2.3",
        title: "IEEE Tech Sprint",
        organizer: "IEEE Student Branch",
        issuer: "IEEE Student Branch",
        outcome: "participated",
        result: "Participation",
        level: "",
        evidence: "Participated in a technical IEEE competition.",
      },
      async () => refreshedResearch,
    )),
    references: [],
    authority: "unconfirmed",
  });
  const refreshedEntry = assess(
    {
      ...entry,
      code: refreshedScan.code,
      title: refreshedScan.title,
      organizer: refreshedScan.organizer,
      issuer: refreshedScan.issuer,
      outcome: refreshedScan.outcome,
      result: refreshedScan.result,
      level: refreshedScan.level,
    },
    [refreshedScan],
    [opportunity],
  );
  const refreshedLedger = calculateLedger(profile, [refreshedEntry]);
  assert.equal(refreshedLedger.rows[0].provisional, 10);
  assert.equal(refreshedLedger.rows[0].status, provisional);
  const s3 = await dbA.load();
  await dbA.commit(
    { ...s3, entries: [refreshedEntry] },
    s3.revision,
    refreshedLedger.rows,
    undefined,
    [
      {
        cid: fileId,
        digest: scanKey(fileDigest, 5),
        status: "complete",
        time: Date.now(),
        output: refreshedScan,
      },
    ],
  );
  const updatedLedger = mem.readRaw<{
    rows: Array<{ points: number; provisional: number; status: string }>;
  }>("ledger", a);
  assert.equal(updatedLedger?.rows[0].points, 0);
  assert.equal(updatedLedger?.rows[0].provisional, 10);

  // Deleting activity and planning/completing an opportunity update notices cleanly.
  const s4 = await dbA.load();
  await dbA.commit({ ...s4, entries: [] }, s4.revision, [], {
    action: "delete",
    id: activityId,
  });
  const s5 = await dbA.load();
  assert.equal(s5.entries.length, 0);
  assert.equal(s5.notices.filter((n) => n.activity_id === activityId).length, 0);

  await dbA.commit(
    { ...s5, plan: { [opportunity.id]: "Planned" } },
    s5.revision,
    [],
    { action: "plan", id: opportunity.id, status: "Planned" },
  );
  const s6 = await dbA.load();
  assert.equal(
    s6.notices.filter((n) => n.opportunity_id === opportunity.id && !n.seen).length,
    1,
  );
  await dbA.commit(
    { ...s6, plan: { [opportunity.id]: "Completed" } },
    s6.revision,
    [],
    { action: "plan", id: opportunity.id, status: "Completed" },
  );
  assert.equal((await dbA.load()).notices.length, 0);
});
