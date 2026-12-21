import { randomUUID } from "node:crypto";
import { z } from "zod";
import { PointUpDB, Problem } from "./pointup-db";
import { userId } from "./review";
import { activateFaculty, reserveStaff, staffKey } from "./sfa-store";

const field = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .regex(/[\p{L}\p{N}]/u, "Enter a valid value.");
export const staffFields = z.strictObject({
  name: field,
  college: field.max(200),
  number: field.max(64),
  department: field,
  designation: field,
});
export const submission = staffFields
  .extend({
    password: z
      .string()
      .min(8)
      .max(200)
      .refine(
        (s) => !/^SFA-[a-z0-9]+$/i.test(s),
        "Choose a password different from a linking code.",
      )
      .optional(),
    confirm: z.string().max(200).optional(),
  })
  .refine((v) => v.password === v.confirm, "Passwords do not match.");
export type StaffProfile = z.infer<typeof staffFields> & { email: string };
export type Application = {
  id: string;
  uid: string;
  profile: StaffProfile;
  submittedAt: string;
  status: "Pending" | "Approved" | "Rejected";
  reviewedBy?: string;
  reviewedAt?: string;
  reason?: string;
};
export const decisionSchema = z
  .strictObject({
    uid: userId,
    id: z.uuid(),
    action: z.enum(["approve", "reject"]),
    reason: z.string().trim().max(600),
    checked: z.boolean(),
  })
  .refine(
    (v) => (v.action === "approve" ? v.checked : !!v.reason),
    "Verify the staff appointment before approval or give a reason for rejection.",
  );
type Identity = {
  email: string;
  emailVerification: boolean;
  status: boolean;
  $id: string;
};
type Authority = { role: string; email: string };
export async function provision(
  db: PointUpDB,
  role: "faculty_admin" | "applicant",
  email: string,
) {
  await db.atomic(async (tx) => {
    if (
      (await tx.read("students", tx.uid)) ||
      (await tx.read("faculty", tx.uid))
    )
      throw new Problem("Use a dedicated account.", 409);
    await tx.create("roles", tx.uid, { role, email });
    if (role === "faculty_admin")
      await tx.create("sfa_audit", randomUUID(), {
        actor: "server-operator",
        event: "Registration administrator authorized",
        facultyId: tx.uid,
        at: new Date().toISOString(),
      });
  });
}
async function requireIdentity(
  tx: PointUpDB,
  id: string,
  role: string,
  email: string,
) {
  const record = await tx.read<Authority>("roles", id);
  if (record?.role !== role || record.email !== email)
    throw new Problem("Account is not authorized.", 403);
}
export async function applyForFaculty(db: PointUpDB, profile: StaffProfile) {
  return db.atomic(async (tx) => {
    await requireIdentity(tx, tx.uid, "applicant", profile.email);
    if (
      (await tx.read("students", tx.uid)) ||
      (await tx.read("faculty_applications", tx.uid))
    )
      throw new Problem(
        "This account already has a profile or application.",
        409,
      );
    await reserveStaff(tx, tx.uid, profile);
    const application: Application = {
      id: randomUUID(),
      uid: tx.uid,
      profile,
      submittedAt: new Date().toISOString(),
      status: "Pending",
    };
    await tx.create("faculty_applications", tx.uid, application);
    await tx.create("sfa_audit", randomUUID(), {
      actor: tx.uid,
      event: "Faculty application submitted",
      applicationId: application.id,
      at: application.submittedAt,
    });
    return application;
  });
}
export async function reviewApplication(
  db: PointUpDB,
  email: string,
  d: z.infer<typeof decisionSchema>,
  identity?: Identity,
) {
  return db.atomic(async (tx) => {
    await requireIdentity(tx, tx.uid, "faculty_admin", email);
    if (tx.uid === d.uid) throw new Problem("Self-approval is forbidden.", 403);
    const app = await tx.read<Application>("faculty_applications", d.uid);
    if (
      !app ||
      app.uid !== d.uid ||
      app.status !== "Pending" ||
      app.id !== d.id
    )
      throw new Problem(
        "This application has already changed. Refresh the queue.",
        409,
      );
    await requireIdentity(tx, d.uid, "applicant", app.profile.email);
    if (d.action === "approve") {
      if (
        !d.checked ||
        !identity?.status ||
        !identity.emailVerification ||
        identity.$id !== d.uid ||
        identity.email !== app.profile.email
      )
        throw new Problem(
          "The original verified account and a checked staff appointment are required.",
          403,
        );
      await activateFaculty(tx, d.uid, app.profile);
      app.status = "Approved";
    } else {
      if (!d.reason.trim()) throw new Problem("Give a reason for rejection.");
      const key = staffKey(app.profile);
      const owner = await tx.read<{ facultyId: string }>("faculty_ids", key);
      if (owner?.facultyId !== d.uid)
        throw new Problem("Faculty ID reservation has changed.", 409);
      await tx.remove("faculty_ids", key);
      app.status = "Rejected";
    }
    app.reviewedBy = tx.uid;
    app.reviewedAt = new Date().toISOString();
    app.reason = d.reason;
    await tx.put("faculty_applications", d.uid, app);
    // One terminal decision per application, including concurrent reviews.
    await tx.create("sfa_audit", app.id, {
      actor: tx.uid,
      facultyId: d.uid,
      applicationId: app.id,
      event: "Faculty application " + app.status,
      at: app.reviewedAt,
      reason: d.reason,
      checked: d.checked,
    });
    return app.status;
  });
}
