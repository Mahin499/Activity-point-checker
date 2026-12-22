import { AppwriteException } from "node-appwrite";
import { session, Problem, failure } from "@/lib/server";
import { account } from "@/lib/appwrite-server";
import { applyForFaculty, submission } from "@/lib/faculty-registration";
import { staffKey } from "@/lib/sfa-store";
export async function POST(req: Request) {
  try {
    const { db, email, uid } = await session(req, "applicant", { activity: true });
    const parsed = submission.safeParse(await req.json());
    if (!parsed.success) throw new Problem(parsed.error.issues[0].message);
    const { password, confirm, ...fields } = parsed.data;
    if (password !== confirm) throw new Problem("Passwords do not match.");
    await db.throttle("apply:" + uid, 8, 600000);
    if (await db.read("faculty_applications", uid))
      throw new Problem("An application already exists.", 409);
    if (await db.read("faculty_ids", staffKey(fields)))
      throw new Problem(
        "This faculty ID is registered or awaiting review. Contact your administrator.",
        409,
      );
    const auth = await account();
    if (!auth) throw new Problem("Sign in again.", 401);
    const user = await auth.get();
    if (!user.passwordUpdate) {
      if (!password) throw new Problem("Set and confirm your password.");
      await auth.updatePassword({ password });
    }
    await auth.updateName({ name: fields.name });
    const application = await applyForFaculty(db, { ...fields, email });
    return Response.json({ status: application.status });
  } catch (error) {
    if (error instanceof AppwriteException && error.type.includes("password"))
      return failure(
        new Problem(
          "Use a stronger password that meets the account requirements.",
        ),
      );
    return failure(error);
  }
}
