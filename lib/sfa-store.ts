import { randomBytes, randomUUID } from "node:crypto";
import { PointUpDB, Problem, rowKey } from "./pointup-db";
import { calculateLedger, clean, fingerprint, type Ledger } from "./engine";
import { version } from "./catalog";
import type { State, Command, Entry } from "./model";
import {
  queue,
  closed,
  corrected,
  type Faculty,
  type Advisor,
  type NoticeItem,
  type Portal,
  type StudentSummary,
  type Decision,
} from "./review";

type Stored = Omit<State, "events">;
type Link = { facultyId: string; at: string };
type RecordData = Pick<Stored, "entries" | "profile" | "notices">;
const now = () => new Date().toISOString();
function institution(s: string) {
  const key = clean(s);
  return /^(asiet|adishankarainstituteofengineering(and)?technology)(kalady)?$/.test(
    key,
  )
    ? "asiet"
    : key;
}
function notify(state: RecordData, message: string, id: string | null = null) {
  state.notices.unshift({
    message,
    id: randomUUID(),
    activity_id: id,
    opportunity_id: null,
    seen: false,
  });
}
async function send(
  tx: PointUpDB,
  id: string,
  studentId: string,
  messages: string[],
) {
  const inbox = (await tx.read<NoticeItem[]>("sfa_inbox", id)) || [];
  await tx.put(
    "sfa_inbox",
    id,
    [
      ...messages.map((message) => ({
        message,
        studentId,
        id: randomUUID(),
        at: now(),
        seen: false,
      })),
      ...inbox,
    ].slice(0, 100),
  );
}
async function audit(tx: PointUpDB, event: string, data: object) {
  await tx.create("sfa_audit", randomUUID(), {
    actor: event === "Faculty provisioned" ? "server-operator" : tx.uid,
    event,
    at: now(),
    ...data,
  });
}
function snapshot(e: Entry) {
  return {
    ...e.sfa,
    activityId: e.id,
    code: e.code,
    level: e.level,
    evidence: e.files.map(({ id, hash }) => ({ id, hash })),
  };
}
async function history(
  tx: PointUpDB,
  studentId: string,
  facultyId: string | undefined,
  e: Entry,
) {
  const event = e.sfa!.status;
  // A request can have exactly one submission and one disposition, even on concurrent retries.
  await tx.create(
    "verification_history",
    rowKey(e.sfa!.requestId, event === "Pending" ? "open" : "close"),
    { studentId, facultyId, ...snapshot(e), assessment: e.assessment },
  );
  await audit(tx, event, {
    studentId,
    facultyId,
    requestId: e.sfa!.requestId,
    activityId: e.id,
    reason: e.sfa!.reason,
  });
}
async function requests(
  tx: PointUpDB,
  studentId: string,
  facultyId: string | undefined,
  entries: Entry[],
  rows: Ledger["rows"],
) {
  await tx.put("verifications", studentId, {
    facultyId,
    requests: entries.flatMap((e, i) =>
      e.sfa
        ? [
            {
              ...snapshot(e),
              currentPoints: rows[i].points,
              pending: rows[i].provisional,
            },
          ]
        : [],
    ),
  });
}
async function persist(
  tx: PointUpDB,
  id: string,
  student: Stored,
  facultyId: string,
) {
  student.revision++;
  const { rows } = calculateLedger(student.profile!, student.entries);
  await tx.put("students", id, student);
  await tx.put("ledger", id, { version, revision: student.revision, rows });
  await requests(tx, id, facultyId, student.entries, rows);
}
async function faculty(tx: PointUpDB, id: string) {
  const [f, role] = await Promise.all([
    tx.read<Faculty>("faculty", id),
    tx.read<{ role: string }>("roles", id),
  ]);
  if (!f || role?.role !== "faculty")
    throw new Problem("Faculty account unavailable.", 403);
  return f;
}
function details({
  name,
  number,
  department,
  college,
  designation,
}: Faculty): Advisor {
  return { name, number, department, college, designation };
}
function sameCollege(state: RecordData, f: Faculty) {
  if (
    !state.profile ||
    !institution(f.college) ||
    institution(state.profile.college) !== institution(f.college)
  )
    throw new Problem(
      "Your saved college must match the advisor's college.",
      403,
    );
}
export function staffKey(profile: Pick<Faculty, "college" | "number">) {
  const college = institution(profile.college),
    number = clean(profile.number);
  if (!college || !number)
    throw new Problem("Enter a valid college and faculty ID.");
  return rowKey(college, number);
}
export async function reserveStaff(
  tx: PointUpDB,
  id: string,
  profile: Pick<Faculty, "college" | "number">,
) {
  const key = staffKey(profile);
  if (await tx.read("faculty_ids", key))
    throw new Problem(
      "This faculty ID is already registered or under review at this college. Contact your administrator.",
      409,
    );
  await tx.create("faculty_ids", key, { facultyId: id });
}
export async function activateFaculty(
  tx: PointUpDB,
  id: string,
  profile: Omit<Faculty, "code">,
) {
  const owner = await tx.read<{ facultyId: string }>(
    "faculty_ids",
    staffKey(profile),
  );
  if (owner?.facultyId !== id || (await tx.read("students", id)))
    throw new Problem("Faculty identity conflict.", 409);
  const code = "SFA-" + randomBytes(8).toString("hex").toUpperCase();
  await tx.create("faculty", id, { ...profile, code });
  await tx.create("sfa_codes", rowKey(code), { facultyId: id });
  await tx.put("roles", id, { role: "faculty" });
}
export async function enroll(db: PointUpDB, profile: Omit<Faculty, "code">) {
  await db.atomic(async (tx) => {
    if ((await tx.read("students", tx.uid)) || (await tx.read("roles", tx.uid)))
      throw new Problem(
        "Use a dedicated verified account without a student record or existing role.",
      );
    await reserveStaff(tx, tx.uid, profile);
    await activateFaculty(tx, tx.uid, profile);
    await audit(tx, "Faculty provisioned", { facultyId: tx.uid });
  });
}
export async function connection(db: PointUpDB) {
  const link = await db.read<Link>("assignments", db.uid);
  return link ? details(await faculty(db, link.facultyId)) : null;
}
async function assign(
  tx: PointUpDB,
  id: string,
  facultyId: string,
  student: Stored,
  f: Faculty,
  previous?: Link,
  reason?: string,
) {
  sameCollege(student, f);
  if (id === facultyId || previous?.facultyId === facultyId)
    throw new Problem("Invalid assignment.");
  const link = { facultyId, at: now() };
  if (previous) {
    const old = (await tx.read<string[]>("rosters", previous.facultyId)) || [];
    await tx.put(
      "rosters",
      previous.facultyId,
      old.filter((s) => s !== id),
    );
    await tx.put("assignments", id, link);
  } else await tx.create("assignments", id, link);
  const roster = (await tx.read<string[]>("rosters", facultyId)) || [];
  await tx.put("rosters", facultyId, [...new Set([...roster, id])]);
  await audit(tx, previous ? "Reassigned" : "Linked", {
    studentId: id,
    facultyId,
    previous,
    reason,
  });
  const messages = [student.profile!.name + " linked as a student."];
  for (const e of student.entries) {
    if (!e.sfa) {
      queue(student.profile!, student.entries, e, undefined, true);
      if (e.sfa) await history(tx, id, facultyId, e);
    }
    if (e.sfa && !closed(e)) {
      messages.push(e.title + " · " + e.sfa.status);
      notify(
        student,
        e.title + " sent to " + f.name + " for verification.",
        e.id,
      );
    }
  }
  notify(student, "Connected to " + f.name + " as your Staff Faculty Advisor.");
  await send(tx, facultyId, id, messages);
  await persist(tx, id, student, facultyId);
}
export async function connect(
  db: PointUpDB,
  code: string,
  confirm: boolean,
  verifyAccount?: (id: string, email: string) => Promise<void>,
) {
  await db.throttle("sfa:" + db.uid, 8, 600000);
  return db.atomic(async (tx) => {
    const student = await tx.read<Stored>("students", tx.uid);
    if (!student?.profile) throw new Problem("Save your profile first.");
    if (await tx.read("assignments", tx.uid))
      throw new Problem(
        "Contact your college for a recorded reassignment.",
        409,
      );
    const link = await tx.read<Link>(
      "sfa_codes",
      rowKey(code.trim().toUpperCase()),
    );
    if (!link || link.facultyId === tx.uid)
      throw new Problem("Invalid SFA code.");
    const f = await faculty(tx, link.facultyId);
    sameCollege(student, f);
    if (verifyAccount) await verifyAccount(link.facultyId, f.email);
    if (confirm) await assign(tx, tx.uid, link.facultyId, student, f);
    return details(f);
  });
}
export async function reassign(
  db: PointUpDB,
  id: string,
  newId: string,
  reason: string,
) {
  if (!reason.trim()) throw new Problem("Record a reason for reassignment.");
  await db.atomic(async (tx) => {
    const prev = await tx.read<Link>("assignments", id),
      student = await tx.read<Stored>("students", id);
    if (!prev || !student) throw new Problem("No existing assignment.");
    await assign(
      tx,
      id,
      newId,
      student,
      await faculty(tx, newId),
      prev,
      reason,
    );
  });
}
export async function stageSubmission(
  tx: PointUpDB,
  prior: Stored | null,
  state: RecordData,
  cmd: Command | undefined,
  rows: Ledger["rows"],
) {
  if (!prior && !["student", "admin"].includes(await tx.role()))
    throw new Problem("Student access required.", 403);
  const link = await tx.read<Link>("assignments", tx.uid);
  if (link) sameCollege(state, await faculty(tx, link.facultyId));
  const messages: string[] = [];
  for (const old of prior?.entries || []) {
    if (!old.sfa) continue;
    const next = state.entries.find((e) => e.id === old.id);
    if (!next?.sfa && next)
      throw new Problem(
        "Run the AI check on all original and supporting documents. " +
          (rows.find((r) => r.id === old.id)?.reason ||
            "Review the assessment before resubmitting."),
        409,
      );
    if (!next?.sfa)
      throw new Problem(
        "Retain the original verification record. Recheck this certificate with its evidence.",
        409,
      );
    if (next.sfa.requestId === old.sfa.requestId) continue;
    if (closed(old))
      throw new Problem("A completed review cannot be changed.", 409);
    if (
      old.files.some(
        (f, i) => f.hash !== next.files[i]?.hash || f.id !== next.files[i]?.id,
      )
    )
      throw new Problem(
        "Keep the original documents and append supporting evidence.",
      );
    if (
      old.sfa.status === "Evidence requested" &&
      next.files.length === old.files.length
    )
      throw new Problem("Attach the requested supporting document.");
    await audit(tx, "Resubmitted", {
      studentId: tx.uid,
      previous: old.sfa.requestId,
      requestId: next.sfa.requestId,
    });
  }
  if (cmd?.action === "save") {
    const e = state.entries[0];
    if (e.sfa && rows[0].status === "Duplicate Certificate")
      throw new Problem(
        "Duplicate certificate. Edit the original activity.",
        409,
      );
    if (
      prior?.entries.some(
        (old) =>
          old.sfa &&
          old.id !== e.id &&
          (fingerprint(old) === fingerprint(e) ||
            (clean(e.serial) &&
              clean(old.serial) === clean(e.serial) &&
              clean(e.issuer || e.organizer) ===
                clean(old.issuer || old.organizer))),
      )
    )
      throw new Problem(
        "Duplicate certificate. Use the original verification record.",
        409,
      );
  }
  for (const e of state.entries) {
    if (!e.sfa) continue;
    const previous = prior?.entries.find((o) => o.id === e.id);
    if (previous?.sfa?.requestId === e.sfa.requestId) continue;
    await history(tx, tx.uid, link?.facultyId, e);
    if (link) {
      messages.push(
        (previous?.sfa
          ? "Updated evidence received"
          : "New verification request") +
          " · " +
          state.profile!.name +
          " · " +
          e.title,
      );
      notify(state, e.title + " sent to your SFA for verification.", e.id);
    } else
      notify(
        state,
        e.title + " saved. Link an SFA in Profile for verification.",
        e.id,
      );
  }
  if (link && messages.length) await send(tx, link.facultyId, tx.uid, messages);
  if (state.entries.some((e) => e.sfa))
    await requests(tx, tx.uid, link?.facultyId, state.entries, rows);
}
async function assigned(tx: PointUpDB, id: string, f: Faculty) {
  const link = await tx.read<Link>("assignments", id);
  if (id === tx.uid || link?.facultyId !== tx.uid)
    throw new Problem("Student is not assigned to you.", 403);
  const state = await tx.read<Stored>("students", id);
  if (!state?.profile) throw new Problem("Student unavailable.", 403);
  sameCollege(state, f);
  return state;
}
export async function reviewFile(
  db: PointUpDB,
  id: string,
  requestId: string,
  fileId: string,
) {
  const state = await assigned(db, id, await faculty(db, db.uid));
  const file = state.entries
    .find((e) => e.sfa?.requestId === requestId)
    ?.files.find((f) => f.id === fileId);
  if (!file) throw new Problem("Document unavailable.", 403);
  return file;
}
export async function portal(db: PointUpDB): Promise<Portal> {
  const [profile, roster, inbox] = await Promise.all([
    faculty(db, db.uid),
    db.read<string[]>("rosters", db.uid),
    db.read<NoticeItem[]>("sfa_inbox", db.uid),
  ]);
  const students: StudentSummary[] = [];
  for (let i = 0; i < (roster?.length || 0); i += 10) {
    const batch = await Promise.all(
      roster!.slice(i, i + 10).map(async (id) => {
        const state = await assigned(db, id, profile);
        const { name, register, branch, semester } = state.profile!;
        const l = calculateLedger(state.profile!, state.entries);
        return {
          id,
          name,
          register,
          branch,
          semester,
          confirmed: l.progress,
          pending: l.provisional,
          groups: l.groups,
          target: l.target,
          rejected: state.entries.filter((e) => e.sfa?.status === "Rejected")
            .length,
          requests: state.entries.flatMap((entry, i) =>
            entry.sfa
              ? [{ entry: { ...entry, sfa: entry.sfa }, row: l.rows[i] }]
              : [],
          ),
        };
      }),
    );
    students.push(...batch);
  }
  return {
    profile,
    students,
    inbox: (inbox || []).filter((n) => roster?.includes(n.studentId)),
  };
}
export async function markSeen(db: PointUpDB, ids: string[]) {
  await db.atomic(async (tx) => {
    const items = (await tx.read<NoticeItem[]>("sfa_inbox", tx.uid)) || [];
    await tx.put(
      "sfa_inbox",
      tx.uid,
      items.map((item) =>
        ids.includes(item.id) ? { ...item, seen: true } : item,
      ),
    );
  });
}
export async function decide(db: PointUpDB, d: Decision, preview = false) {
  return db.atomic(async (tx) => {
    const f = await faculty(tx, tx.uid);
    const student = await assigned(tx, d.studentId, f);
    const { entries } = student;
    const i = entries.findIndex((e) => e.id === d.activityId);
    const original = entries[i];
    if (
      !original?.sfa ||
      original.sfa.requestId !== d.requestId ||
      original.sfa.status !== "Pending"
    )
      throw new Problem("Request has changed or was already reviewed.", 409);
    if (d.action !== "approve" && !d.reason)
      throw new Problem("Explain the decision and any evidence needed.");
    const before = calculateLedger(student.profile!, entries);
    if (d.action === "approve") {
      if (original.sfa.ruleVersion !== version)
        throw new Problem(
          "The handbook version changed. Request updated evidence.",
        );
      try {
        entries[i] = corrected(original, d, f.name, tx.uid);
      } catch (error) {
        throw new Problem((error as Error).message);
      }
      const after = calculateLedger(student.profile!, entries);
      const row = after.rows[i];
      if (!row.points || row.status !== "SFA Approved")
        throw new Problem("Cannot approve. " + row.reason, 409);
      if (before.rows.some((r, j) => r.points > after.rows[j].points))
        throw new Problem(
          "This award would displace a counted certificate.",
          409,
        );
      if (preview) return { status: "Preview", confirmed: row.points };
      entries[i].sfa!.confirmed = row.points;
    } else {
      original.sfa = {
        ...original.sfa,
        status: d.action === "reject" ? "Rejected" : "Evidence requested",
        reason: d.reason,
        reviewedAt: now(),
        reviewer: f.name,
        reviewerId: tx.uid,
      };
    }
    const e = entries[i],
      review = e.sfa!;
    notify(
      student,
      e.title +
        " · " +
        review.status +
        " by " +
        f.name +
        (review.reason ? " · " + review.reason : ""),
      e.id,
    );
    const ledger = calculateLedger(student.profile!, entries);
    if (d.action !== "evidence")
      notify(
        student,
        "Points updated · " +
          ledger.progress +
          " confirmed · " +
          ledger.provisional +
          " provisional.",
        e.id,
      );
    await history(tx, d.studentId, tx.uid, e);
    await persist(tx, d.studentId, student, tx.uid);
    return { status: review.status, confirmed: review.confirmed };
  });
}
