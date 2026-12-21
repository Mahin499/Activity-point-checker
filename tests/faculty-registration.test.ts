import test from "node:test";
import assert from "node:assert/strict";
import { MemoryAppwrite } from "./appwrite-memory";
import { PointUpDB, rowKey } from "../lib/pointup-db";
import {
  applyForFaculty,
  decisionSchema,
  provision,
  reviewApplication,
  submission,
} from "../lib/faculty-registration";
import { staffKey } from "../lib/sfa-store";
import type { Faculty } from "../lib/review";
import { authBodySchema } from "../lib/auth-helpers";

const profile = {
  name: "Test Advisor",
  designation: "Assistant Professor",
  email: "staff@example.com",
  college: "ASIET",
  department: "Engineering",
  number: "ID-101",
};
const adminEmail = "officer@example.com";
async function setup() {
  const memory = new MemoryAppwrite(false);
  const create = () =>
    new PointUpDB(memory.tables("admin"), crypto.randomUUID());
  const admin = create(),
    applicant = create();
  await provision(admin, "faculty_admin", adminEmail);
  await provision(applicant, "applicant", profile.email);
  const application = await applyForFaculty(applicant, profile);
  const decision = decisionSchema.parse({
    uid: applicant.uid,
    id: application.id,
    checked: true,
    reason: "",
    action: "approve",
  });
  const identity = {
    $id: applicant.uid,
    email: profile.email,
    emailVerification: true,
    status: true,
  };
  return { create, admin, applicant, application, decision, identity };
}
test("Public registration cannot select a role, inject an approval, omit staff details or use a linking code", () => {
  const { email, ...fields } = profile;
  assert.ok(
    authBodySchema.safeParse({ action: "register-faculty", email }).success,
  );
  assert.ok(
    !authBodySchema.safeParse({
      action: "register-faculty",
      email,
      role: "faculty",
    }).success,
  );
  for (const bad of [
    { designation: "" },
    { department: "" },
    { number: "-" },
    { college: "" },
    { name: "" },
    { role: "faculty" },
    { code: "SFA-123456" },
    { status: "Approved" },
    { password: "password", confirm: "password1" },
    { password: "SFA-ABC123", confirm: "SFA-ABC123" },
  ])
    assert.ok(!submission.safeParse({ ...fields, ...bad }).success);
});
test("Administrator sign-off requires independent role, verified identity and one atomic decision", async () => {
  const { create, applicant, admin, decision, identity } = await setup();
  assert.equal(await applicant.role(), "applicant");
  assert.equal(await applicant.read("faculty", applicant.uid), null);
  assert.ok(!decisionSchema.safeParse({ ...decision, checked: false }).success);
  for (const actor of [applicant, create()])
    await assert.rejects(
      reviewApplication(actor, profile.email, decision, identity),
    );
  const publisher = create();
  await publisher.put("roles", publisher.uid, { role: "admin" });
  await assert.rejects(
    reviewApplication(publisher, adminEmail, decision, identity),
  );
  for (const bad of [
    { emailVerification: false },
    { status: false },
    { email: adminEmail },
    { $id: admin.uid },
  ])
    await assert.rejects(
      reviewApplication(admin, adminEmail, decision, { ...identity, ...bad }),
    );
  const approve = () =>
    reviewApplication(admin, adminEmail, decision, identity);
  const outcomes = await Promise.allSettled([approve(), approve()]);
  assert.equal(outcomes.filter((r) => r.status === "fulfilled").length, 1);
  const approved = await applicant.read<Faculty>("faculty", applicant.uid);
  assert.ok(approved && /^SFA-[0-9A-F]{16}$/.test(approved.code));
  assert.deepEqual(await admin.read("sfa_codes", rowKey(approved.code)), {
    facultyId: applicant.uid,
  });
  assert.equal(await applicant.role(), "faculty");
  await assert.rejects(approve());
});
test("Duplicate staff IDs are scoped to college and protected from impersonation", async () => {
  const { create, applicant, identity, admin, decision } = await setup();
  const second = create(),
    email = "another@example.com";
  const duplicate = {
    ...profile,
    email,
    college: "Adi Shankara Institute of Engineering and Technology, Kalady",
    number: "id 101",
  };
  await provision(second, "applicant", email);
  await assert.rejects(applyForFaculty(second, duplicate), /ID/);
  await assert.rejects(applyForFaculty(applicant, profile), /already/);
  await assert.rejects(
    applyForFaculty(second, { ...profile, college: "Other" }),
    /authorized/,
  );
  assert.equal(
    await reviewApplication(
      admin,
      adminEmail,
      { ...decision, action: "reject", reason: "Appointment unconfirmed" },
      identity,
    ),
    "Rejected",
  );
  assert.equal(await applicant.read("faculty", applicant.uid), null);
  assert.equal(await applicant.read("faculty_ids", staffKey(profile)), null);
  await assert.rejects(
    reviewApplication(admin, adminEmail, decision, identity),
  );
  assert.equal((await applyForFaculty(second, duplicate)).status, "Pending");
  const student = create();
  await student.put("students", student.uid, {});
  await assert.rejects(provision(student, "applicant", email));
});
