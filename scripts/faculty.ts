import { Client, TablesDB, Users } from "node-appwrite";
import { endpoint, projectId } from "../lib/config";
import { PointUpDB, Problem } from "../lib/pointup-db";
import { enroll, reassign } from "../lib/sfa-store";
import { provision } from "../lib/faculty-registration";
import { userId } from "../lib/review";

async function main() {
  const [action, id, collegeOrStudent, departmentOrReason, number] =
    process.argv.slice(2).map((v) => v.trim());
  if (
    !process.env.APPWRITE_API_KEY ||
    !userId.safeParse(id).success ||
    !(
      action === "authorize-admin" ||
      (collegeOrStudent &&
        departmentOrReason &&
        ((action === "create" && number) ||
          (action === "reassign" &&
            userId.safeParse(collegeOrStudent).success)))
    )
  )
    throw new Problem(
      "Use authorize-admin <verified-user-id>, create <facultyUserId> <college> <department> <staffNumber> or reassign <newFacultyUserId> <studentUserId> <reason>.",
    );
  const client = new Client()
    .setEndpoint(endpoint)
    .setProject(projectId)
    .setKey(process.env.APPWRITE_API_KEY);
  const user = await new Users(client).get({ userId: id });
  if (!user.status || !user.emailVerification || !user.name.trim())
    throw new Problem(
      "Require an enabled account with a full name and verified email.",
    );
  const tables = new TablesDB(client);
  if (action === "authorize-admin")
    await provision(new PointUpDB(tables, id), "faculty_admin", user.email);
  else if (action === "create")
    await enroll(new PointUpDB(tables, id), {
      name: user.name,
      email: user.email,
      college: collegeOrStudent,
      department: departmentOrReason,
      number,
    });
  else
    await reassign(
      new PointUpDB(tables, "server-operator"),
      collegeOrStudent,
      id,
      departmentOrReason,
    );
  console.log("Faculty operation recorded.");
}
main().catch((e) => {
  console.error(
    e instanceof Problem
      ? e.message
      : "Check Appwrite project, permissions and account.",
  );
  process.exitCode = 1;
});
