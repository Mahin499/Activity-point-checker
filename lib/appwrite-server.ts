import "server-only";
import { Account, Client, Storage, TablesDB, Users, type Models } from "node-appwrite";
import { cookies } from "next/headers";
import { endpoint, projectId, site } from "./config";
import {
  ACTIVITY_COOKIE,
  evaluateIdleState,
  sessionDigest,
  signActivityToken,
  writeIdleRecord,
} from "./inactivity";

export const sessionCookie = "pointup_appwrite";
export const cookieOptions = {
  httpOnly: true,
  secure: site.startsWith("https:"),
  sameSite: "lax",
  path: "/",
} as const;

function client() {
  return new Client().setEndpoint(endpoint).setProject(projectId);
}

export function admin() {
  const key = process.env.APPWRITE_API_KEY;
  if (!key) throw Error("Missing APPWRITE_API_KEY");
  const c = client().setKey(key);
  return {
    account: new Account(c),
    tables: new TablesDB(c),
    storage: new Storage(c),
    users: new Users(c),
  };
}

export async function account() {
  const secret = (await cookies()).get(sessionCookie)?.value;
  return secret ? new Account(client().setSession(secret)) : null;
}

export async function revokeIdleSession(secret: string, uid?: string) {
  const key = process.env.APPWRITE_API_KEY;
  const sessionClient = new Account(client().setSession(secret));
  await Promise.all([
    sessionClient.deleteSession({ sessionId: "current" }).catch(() => {}),
    key
      ? writeIdleRecord(new TablesDB(client().setKey(key)), sessionDigest(key, secret), {
          uid: uid || "",
          lastActiveAt: 0,
          revoked: true,
        })
      : Promise.resolve(),
  ]);
  try {
    const jar = await cookies();
    jar.delete(sessionCookie);
    jar.delete(ACTIVITY_COOKIE);
  } catch {
    // Ignore when called inside Server Component render
  }
}

export async function currentUser() {
  const jar = await cookies();
  const secret = jar.get(sessionCookie)?.value;
  if (!secret) return null;
  const session = new Account(client().setSession(secret));
  const key = process.env.APPWRITE_API_KEY;

  try {
    if (!key) {
      return await session.get();
    }
    const tables = new TablesDB(client().setKey(key));
    const activityToken = jar.get(ACTIVITY_COOKIE)?.value;
    const [user, appwriteSession] = await Promise.all([
      session.get(),
      activityToken ? Promise.resolve(null) : session.getSession({ sessionId: "current" }).catch(() => null),
    ]);
    const createdMs = appwriteSession?.$createdAt
      ? Date.parse(appwriteSession.$createdAt)
      : undefined;
    const idle = await evaluateIdleState({
      key,
      tables,
      secret,
      uid: user.$id,
      cookieToken: activityToken,
      sessionCreatedAtMs: createdMs,
    });
    if (!idle.active) {
      await revokeIdleSession(secret, user.$id);
      return null;
    }
    return user;
  } catch (error) {
    if ((error as { code?: number }).code === 401) return null;
    throw error;
  }
}

export async function touchCurrentIdleSession(
  secret: string,
  uid: string,
  expireAt?: number,
) {
  const key = process.env.APPWRITE_API_KEY;
  if (!key) return { active: true as const, lastActiveAt: Date.now() };
  const jar = await cookies();
  const tables = new TablesDB(client().setKey(key));
  const check = await evaluateIdleState({
    key,
    tables,
    secret,
    uid,
    cookieToken: jar.get(ACTIVITY_COOKIE)?.value,
  });
  if (!check.active) {
    await revokeIdleSession(secret, uid);
    return check;
  }
  const now = Date.now();
  const sid = sessionDigest(key, secret);
  await writeIdleRecord(tables, sid, { uid, lastActiveAt: now, revoked: false });
  jar.set(ACTIVITY_COOKIE, signActivityToken(key, sid, uid, now), {
    ...cookieOptions,
    ...(expireAt ? { expires: new Date(expireAt) } : { maxAge: 86400 * 30 }),
  });
  return { active: true as const, lastActiveAt: now };
}

export async function signIn(s: Models.Session, initialPassword?: string) {
  if (!s.secret) throw Error("No session secret");
  const signedIn = new Account(client().setSession(s.secret));
  const user = await signedIn.get();
  if (!user.emailVerification) {
    await signedIn.deleteSession({ sessionId: "current" });
    return false;
  }
  // The first OTP verification can clear the password on an unverified account.
  // Only the new verified session can complete setup. Never replace an existing password.
  if (initialPassword && !user.passwordUpdate) {
    await signedIn.updatePassword({ password: initialPassword });
  }
  const jar = await cookies();
  const expires = new Date(s.expire);
  jar.set(sessionCookie, s.secret, { ...cookieOptions, expires });
  const key = process.env.APPWRITE_API_KEY;
  if (key) {
    const now = Date.now();
    const sid = sessionDigest(key, s.secret);
    const tables = new TablesDB(client().setKey(key));
    await writeIdleRecord(tables, sid, { uid: user.$id, lastActiveAt: now, revoked: false });
    jar.set(ACTIVITY_COOKIE, signActivityToken(key, sid, user.$id, now), {
      ...cookieOptions,
      expires,
    });
  }
  return true;
}
