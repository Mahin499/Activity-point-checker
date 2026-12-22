import { NextResponse, type NextRequest } from "next/server";
import { ID, AppwriteException, Query } from "node-appwrite";
import { cookies } from "next/headers";
import { configured, site } from "@/lib/config";
import {
  admin,
  account,
  currentUser,
  revokeIdleSession,
  touchCurrentIdleSession,
  sessionCookie,
  cookieOptions,
  signIn,
} from "@/lib/appwrite-server";
import { ACTIVITY_COOKIE } from "@/lib/inactivity";
import {
  authBodySchema,
  hmacHex,
  mapAuthError,
  signChallenge,
  verifyChallenge,
} from "@/lib/auth-helpers";
import { provision } from "@/lib/faculty-registration";
import { PointUpDB, Problem } from "@/lib/pointup-db";

const challengeCookie = "pointup_challenge";

export async function POST(request: NextRequest) {
  if (!configured) {
    return NextResponse.json(
      { error: "Appwrite setup required." },
      { status: 503 },
    );
  }

  if (request.headers.get("origin") !== new URL(site).origin) {
    return NextResponse.json(
      {
        error:
          "Origin mismatch. Ensure NEXT_PUBLIC_SITE_URL matches this browser URL.",
      },
      { status: 403 },
    );
  }

  if (
    !request.headers.get("content-type")?.startsWith("application/json") ||
    Number(request.headers.get("content-length")) > 4096
  ) {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  let rawText = "";
  let raw: unknown;
  try {
    rawText = await request.text();
    if (rawText.length > 4096) {
      return NextResponse.json({ error: "Invalid request." }, { status: 400 });
    }
    raw = JSON.parse(rawText);
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = authBodySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid input." },
      { status: 400 },
    );
  }

  const input = parsed.data;
  const response = NextResponse.json({ ok: true });
  const fail = (error: string, status = 400, extra?: Record<string, unknown>) =>
    NextResponse.json({ error, ...extra }, { status });
  const jar = await cookies();

  try {
    if (input.action === "sign-out" || input.action === "timeout-sign-out") {
      const secret = jar.get(sessionCookie)?.value;
      jar.delete(sessionCookie);
      jar.delete(ACTIVITY_COOKIE);
      jar.delete(challengeCookie);
      jar.delete("pointup_flow");
      if (secret) {
        await revokeIdleSession(secret);
      } else {
        const signed = await account();
        if (signed) {
          await signed.deleteSession({ sessionId: "current" }).catch(() => {});
        }
      }
      return response;
    }

    if (input.action === "activity" || input.action === "stay-signed-in") {
      const secret = jar.get(sessionCookie)?.value;
      const user = await currentUser();
      if (!user || !user.emailVerification || !secret) {
        jar.delete(sessionCookie);
        jar.delete(ACTIVITY_COOKIE);
        return NextResponse.json(
          {
            error:
              "You have been signed out due to 10 minutes of inactivity. Please sign in again to continue.",
            timeout: true,
          },
          { status: 401, headers: { "Cache-Control": "private, no-store" } },
        );
      }
      const touched = await touchCurrentIdleSession(secret, user.$id);
      if (!touched.active) {
        jar.delete(sessionCookie);
        jar.delete(ACTIVITY_COOKIE);
        return NextResponse.json(
          {
            error:
              "You have been signed out due to 10 minutes of inactivity. Please sign in again to continue.",
            timeout: true,
          },
          { status: 401, headers: { "Cache-Control": "private, no-store" } },
        );
      }
      return NextResponse.json(
        { ok: true, lastActiveAt: touched.lastActiveAt },
        { headers: { "Cache-Control": "private, no-store" } },
      );
    }

    const key = process.env.APPWRITE_API_KEY;
    if (!key) return fail("Appwrite server key required.", 503);

    const { account: auth, tables, users } = admin();
    const recovery =
      input.action === "send-reset" || input.action === "reset-password";
    const sending = [
      "send-otp",
      "faculty-otp",
      "resend-verification",
      "sign-up",
      "register-faculty",
      "send-reset",
    ].includes(input.action);
    const scope =
      (sending
        ? "send:"
        : input.action === "sign-in"
          ? "password:"
          : "verify:") + input.email;

    await new PointUpDB(tables, "auth").throttle(
      hmacHex(key, scope),
      sending ? 1 : 6,
      60000,
    );

    if (input.action === "sign-in") {
      const session = await auth.createEmailPasswordSession({
        email: input.email,
        password: input.password,
      });
      if (!(await signIn(session))) {
        return fail(
          "Verify your email first using the 6-digit code sent to your inbox.",
          403,
          { verify: true },
        );
      }
      const role = await new PointUpDB(tables, session.userId).role();
      const isFacultyRole = ["faculty", "applicant", "faculty_admin"].includes(
        role,
      );
      if (input.portal === "faculty" && !isFacultyRole) {
        await revokeIdleSession(session.secret);
        jar.delete(sessionCookie);
        jar.delete(ACTIVITY_COOKIE);
        return fail(
          "This account is not authorized for Faculty (SFA) access. Use Student login.",
          403,
        );
      }
      return NextResponse.json({
        ok: true,
        role,
        redirect: isFacultyRole ? "/faculty" : "/",
      });
    }

    if (sending) {
      if (input.action === "faculty-otp") {
        const result = await users.list({
          queries: [Query.equal("email", input.email), Query.limit(1)],
        });
        const id = result.users[0]?.$id;
        if (
          !id ||
          !["applicant", "faculty", "faculty_admin"].includes(
            await new PointUpDB(tables, id).role(),
          )
        ) {
          jar.delete(challengeCookie);
          return response;
        }
      }
      if (input.action === "register-faculty") {
        // Appwrite enforces email uniqueness. Never upgrade an existing student identity.
        const user = await users.create({
          userId: ID.unique(),
          email: input.email,
        });
        try {
          await provision(
            new PointUpDB(tables, user.$id),
            "applicant",
            user.email,
          );
        } catch (error) {
          // Only undo our newly-created passwordless identity on an uncommitted registration.
          const db = new PointUpDB(tables, user.$id);
          if (
            !(await db.read("roles", user.$id)) &&
            !(await db.read("students", user.$id))
          )
            await users.delete({ userId: user.$id });
          throw error;
        }
      }
      if (input.action === "sign-up") {
        await auth.create({
          userId: ID.unique(),
          email: input.email,
          password: input.password,
          name: input.name,
        });
      }
      const token = recovery
        ? await auth.createRecoveryOTP({ email: input.email })
        : await auth.createEmailToken({
            userId: ID.unique(),
            email: input.email,
          });
      jar.set(
        challengeCookie,
        signChallenge(key, token.$id, input.email, recovery),
        { ...cookieOptions, maxAge: 900 },
      );
      return response;
    }

    const tokenId = verifyChallenge(
      key,
      jar.get(challengeCookie)?.value,
      input.email,
      recovery,
    );
    if (!tokenId) return fail("Request a new code in this browser.");

    if (input.action === "reset-password") {
      await auth.updateRecoveryOTP({
        tokenId,
        secret: input.otp,
        password: input.password,
      });
      const existingSecret = jar.get(sessionCookie)?.value;
      if (existingSecret) await revokeIdleSession(existingSecret);
      jar.delete(sessionCookie);
      jar.delete(ACTIVITY_COOKIE);
    } else if (
      input.action === "verify-otp" ||
      input.action === "verify-email"
    ) {
      const session = await auth.createSession({ tokenId, secret: input.otp });
      if (
        !(await signIn(
          session,
          input.action === "verify-email" ? input.password : undefined,
        ))
      ) {
        return fail("Email verification required.", 403, { verify: true });
      }
      const role = await new PointUpDB(tables, session.userId).role();
      const redirect = ["faculty", "applicant", "faculty_admin"].includes(role)
        ? "/faculty"
        : "/";
      jar.delete(challengeCookie);
      return NextResponse.json({ ok: true, role, redirect });
    } else {
      return fail("Invalid request.");
    }

    jar.delete(challengeCookie);
    return response;
  } catch (error) {
    if (error instanceof Problem) return fail(error.message, error.status);
    if (error instanceof AppwriteException) {
      const mapped = mapAuthError(input, error);
      if (mapped.ok) return response;
      return fail(
        mapped.error || "Could not complete the request.",
        mapped.status,
      );
    }
    return fail("Authentication unavailable. Please retry.", 503);
  }
}
