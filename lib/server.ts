import "server-only";
import { Permission, Role } from "node-appwrite";
import { cookies } from "next/headers";
import { configured, site, bucketId } from "./config";
import {
  admin,
  currentUser,
  sessionCookie,
  touchCurrentIdleSession,
} from "./appwrite-server";
import { ACTIVITY_COOKIE } from "./inactivity";
import { PointUpDB, Problem } from "./pointup-db";

export { Problem };
export type DB = PointUpDB;

export const failure = (e: unknown) =>
  Response.json(
    {
      error:
        e instanceof Problem
          ? e.message
          : "Could not complete the request. Check the connection and Appwrite configuration.",
    },
    { status: e instanceof Problem ? e.status : 503 },
  );

export async function session(
  req: Request,
  access: "student" | "faculty" | "applicant" | "faculty_admin" = "student",
  options?: { activity?: boolean },
) {
  if (!configured) throw new Problem("Appwrite setup required.", 503);
  if (req.method === "POST") {
    if (req.headers.get("origin") !== new URL(site).origin)
      throw new Problem("Origin mismatch. Check NEXT_PUBLIC_SITE_URL.", 403);
    if (
      !req.headers.get("content-type")?.startsWith("application/json") ||
      Number(req.headers.get("content-length")) > 64000
    )
      throw new Problem("Invalid request.", 403);
  }
  const jar = await cookies();
  const hadSessionCookie = !!jar.get(sessionCookie)?.value;
  const user = await currentUser();
  if (!user) {
    if (hadSessionCookie) {
      jar.delete(sessionCookie);
      jar.delete(ACTIVITY_COOKIE);
      throw new Problem(
        "You have been signed out due to 10 minutes of inactivity. Please sign in again to continue.",
        401,
      );
    }
    throw new Problem("Sign in first.", 401);
  }
  if (!user.emailVerification) throw new Problem("Verify your email first.", 403);
  if (!process.env.APPWRITE_API_KEY)
    throw new Problem("Appwrite server key required.", 503);
  const db = new PointUpDB(admin().tables, user.$id);
  const role = await db.role();
  if ((role === "admin" ? "student" : role) !== access)
    throw new Problem("This account cannot access this workspace.", 403);
  if (
    access !== "student" &&
    (await db.read<{ email: string }>(
      access === "faculty" ? "faculty" : "roles",
      db.uid,
    ))?.email !== user.email
  )
    throw new Problem("Faculty identity needs administrator review.", 403);

  // Explicit user write actions may extend the idle timer; background polls and JWT refreshes never do.
  if (options?.activity) {
    const secret = jar.get(sessionCookie)?.value;
    if (secret) {
      const touched = await touchCurrentIdleSession(secret, user.$id);
      if (!touched.active) {
        throw new Problem(
          "You have been signed out due to 10 minutes of inactivity. Please sign in again to continue.",
          401,
        );
      }
    }
  }
  return { db, uid: user.$id, email: user.email, role, hasPassword: !!user.passwordUpdate };
}

export async function loadState(db: DB, uid: string) {
  if (uid !== db.uid) throw new Problem("Private student records.", 403);
  return db.load();
}

export async function ownedFile(uid: string, fileId: string) {
  const { storage } = admin();
  const file = await storage.getFile({ bucketId, fileId });
  if (
    file.$permissions.length !== 1 ||
    file.$permissions[0] !== Permission.read(Role.user(uid))
  )
    throw new Problem("Private document.", 403);
  return { storage, file };
}
