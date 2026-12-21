import assert from "node:assert/strict";
import test from "node:test";
import { MemoryAppwrite } from "./appwrite-memory";
import { PointUpDB } from "../lib/pointup-db";
import {
  enroll,
  connect,
  portal,
  decide,
  reviewFile,
  reassign,
} from "../lib/sfa-store";
import { decision, queue, type Decision, type Faculty } from "../lib/review";
import {
  initial,
  blank,
  empty,
  update,
  command,
  type Entry,
  type State,
} from "../lib/model";
import { calculateLedger } from "../lib/engine";

const profile = {
  ...initial,
  name: "Test Student",
  register: "TEST123",
  branch: "CS",
  college: "Example College",
  admission: "2024-07-01",
  graduation: "2028-06-01",
};
function activity(
  level: import("../lib/research").EventLevel | "" = "Zonal",
  code = "2.3",
): Entry {
  return {
    ...blank(4),
    code,
    level,
    title: "Technical Symposium " + crypto.randomUUID(),
    holder: profile.name,
    date: "2025-09-01",
    organizer: "IEEE Student Branch",
    proof: true,
    outcome: "participated",
    files: [
      {
        id: crypto.randomUUID(),
        name: "test.png",
        type: "image/png",
        hash: crypto.randomUUID().replaceAll("-", "").repeat(2),
      },
    ],
    assessment: {
      research: level
        ? {
            level,
            searched: true,
            status: "inferred",
            sources: [
              {
                url: "https://example.org/",
                title: "Example",
                evidence: "Test",
              },
            ],
            reason: "Test",
            model: "test",
            checkedAt: new Date().toISOString(),
          }
        : undefined,
      flags: [],
      missing: [],
      issuerVerified: false,
      referenceNote: "",
    },
  };
}
async function fixture(entries: Entry[] = [], category = profile.category) {
  const mem = new MemoryAppwrite(false);
  const account = () => new PointUpDB(mem.tables("admin"), crypto.randomUUID());
  const student = account(),
    advisor = account(),
    other = account();
  for (const user of [advisor, other])
    await enroll(user, {
      name: "Test Advisor",
      department: "CS",
      college: profile.college,
      email: "test@example.org",
      number: user.uid,
    });
  await student.put("students", student.uid, {
    ...empty,
    profile: { ...profile, category },
    entries,
  });
  const code = (await advisor.read<Faculty>("faculty", advisor.uid))!.code;
  const state = () =>
    student.read<State>("students", student.uid).then((s) => s!);
  const save = async (e: Entry) => {
    const prev = await state(),
      cmd = { action: "save" as const, claim: e };
    const next = update(prev, cmd);
    queue(
      prev.profile!,
      next.entries,
      e,
      prev.entries.find((x) => x.id === e.id),
    );
    await student.commit(
      next,
      prev.revision,
      calculateLedger(prev.profile!, next.entries).rows,
      cmd,
    );
    return e;
  };
  const act = (e: Entry, action: Decision["action"] = "approve"): Decision => ({
    studentId: student.uid,
    action,
    requestId: e.sfa!.requestId,
    activityId: e.id,
    reason: "Evidence checked",
  });
  return { student, advisor, other, code, state, save, act };
}
test("Linking migrates only pending records and isolates documents, roles and reassignment", async () => {
  const prior = activity(),
    eligible = activity("", "2.5");
  const { student, advisor, other, code, state, act } = await fixture([
    prior,
    eligible,
  ]);
  await assert.rejects(connect(student, "invalid", false));
  await connect(student, code, false);
  assert.equal((await portal(advisor)).students.length, 0);
  await connect(student, code, true);
  const [pending, kept] = (await state()).entries;
  assert.equal(pending.sfa?.estimated, 5);
  assert.equal(kept.sfa, undefined);
  await assert.rejects(connect(student, code, true));
  await assert.rejects(decide(student, act(pending)));
  await assert.rejects(decide(other, act(pending)));
  await assert.rejects(
    reviewFile(other, student.uid, pending.sfa!.requestId, pending.files[0].id),
  );
  await reassign(advisor, student.uid, other.uid, "Section transfer");
  await assert.rejects(decide(advisor, act(pending)));
  assert.equal((await portal(advisor)).inbox.length, 0);
  await decide(other, act(pending));
  assert.equal((await portal(other)).students[0].confirmed, 10);
  assert.equal((await portal(advisor)).students.length, 0);
});
test("Review transitions, original evidence and immutable history protect the award", async () => {
  const { student, advisor, code, state, save, act } = await fixture();
  await connect(student, code, true);
  const e = await save(activity());
  const d = act(e);
  assert.equal(decision.safeParse({ ...d, points: 100 }).success, false);
  assert.equal(
    "sfa" in
      (command.parse({ action: "save", claim: e }) as { claim: Entry }).claim,
    false,
  );
  await decide(advisor, act(e, "evidence"));
  await assert.rejects(decide(advisor, d));
  const revised = { ...e, sfa: undefined };
  await assert.rejects(save({ ...revised }));
  const next = await save({
    ...revised,
    files: [...e.files, ...activity().files],
  });
  await assert.rejects(decide(advisor, d));
  const results = await Promise.allSettled([
    decide(advisor, act(next)),
    decide(advisor, act(next)),
  ]);
  assert.equal(results.filter((x) => x.status === "fulfilled").length, 1);
  const rejected = await save(activity());
  await decide(advisor, act(rejected, "reject"));
  const records = await state();
  const l = calculateLedger(profile, records.entries);
  assert.equal(l.progress, 5);
  assert.equal(l.provisional, 0);
  assert.equal(l.rows[0].status, "SFA Rejected");
  const del = { action: "delete" as const, id: rejected.id };
  await assert.rejects(
    student.commit(update(records, del), records.revision, [], del),
  );
  assert.equal((await state()).entries.length, 2);
});
test("Current category and group balances cap approvals including corrections", async () => {
  for (const category of ["Regular", "PwD"] as const) {
    const { student, advisor, code, state, save, act } = await fixture(
      [],
      category,
    );
    await connect(student, code, true);
    for (let i = 0; i < (category === "Regular" ? 2 : 1); i++) {
      const e = await save(activity("National"));
      await decide(advisor, act(e));
    }
    const e = await save(activity("Zonal"));
    const corrected = { ...act(e), level: "International" };
    assert.equal(
      (await decide(advisor, corrected, true)).confirmed,
      category === "Regular" ? 10 : 5,
    );
    await decide(advisor, corrected);
    const blocked = await save(activity());
    await assert.rejects(decide(advisor, act(blocked)));
    const s = await state();
    assert.equal(
      calculateLedger(s.profile!, s.entries).progress,
      category === "Regular" ? 40 : 20,
    );
  }
});
test("An SFA cannot waive handbook approval or award a non-candidate category", async () => {
  const { student, advisor, code, save, act } = await fixture();
  await connect(student, code, true);
  const e = await save(activity("National", "2.1"));
  await assert.rejects(decide(advisor, act(e)));
  await assert.rejects(decide(advisor, { ...act(e), code: "2.20" }));
  assert.equal(
    (await decide(advisor, { ...act(e), approvalProof: true })).confirmed,
    20,
  );
});

test("College checks, assignment lock and linking code quota are enforced", async () => {
  const { student, code, state } = await fixture();
  const otherCollege = { ...profile, college: "Another college" };
  const start = await state();
  await student.put("students", student.uid, {
    ...start,
    profile: otherCollege,
  });
  await assert.rejects(connect(student, code, false), /college/);
  await student.put("students", student.uid, start);
  await connect(student, code, true);
  const next = await state();
  const cmd = { action: "profile" as const, profile: otherCollege };
  await assert.rejects(
    student.commit(update(next, cmd), next.revision, [], cmd),
    /college/,
  );
  assert.equal((await state()).profile?.college, profile.college);
  const target = await fixture();
  for (let i = 0; i < 8; i++)
    await assert.rejects(connect(target.student, "invalid", false), /Invalid/);
  await assert.rejects(connect(target.student, target.code, false), /Too many/);
});
test("New handbook-required reviews stay provisional, ordinary eligible records continue and invalid evidence cannot be approved", async () => {
  const { student, advisor, code, save, act, state } = await fixture();
  const e = await save(activity("", "2.5"));
  const ordinary = await save({ ...activity("", "2.20"), working: 10 });
  assert.equal(ordinary.sfa, undefined);
  assert.equal(e.sfa?.estimated, 5);
  await connect(student, code, true);
  const before = (await portal(advisor)).students[0];
  assert.equal(before.confirmed, 10);
  assert.equal(before.pending, 5);
  await decide(advisor, act(e));
  const after = (await portal(advisor)).students[0];
  assert.equal(after.confirmed, 15);
  assert.equal(after.pending, 0);
  const invalid = await save({ ...activity(), holder: "Unrelated Person" });
  assert.equal(invalid.sfa, undefined);
  assert.equal(calculateLedger(profile, (await state()).entries).progress, 15);
});
