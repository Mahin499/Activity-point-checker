import test from "node:test";
import assert from "node:assert/strict";
import {
  authBodySchema,
  mapAuthError,
  signChallenge,
  verifyChallenge,
} from "../lib/auth-helpers";

test("Appwrite auth payload schemas enforce 6-digit OTPs, email normalization, and passwords", () => {
  const send = authBodySchema.parse({
    action: "send-otp",
    email: "  Student@Example.EDU  ",
  });
  assert.deepEqual(send, {
    action: "send-otp",
    email: "student@example.edu",
  });

  assert.equal(
    authBodySchema.safeParse({
      action: "verify-otp",
      email: "student@example.edu",
      otp: "12345",
    }).success,
    false,
  );
  assert.equal(
    authBodySchema.safeParse({
      action: "sign-up",
      email: "student@example.edu",
      password: "short",
      name: "Mira",
    }).success,
    false,
  );
  assert.equal(
    authBodySchema.safeParse({
      action: "reset-password",
      email: "student@example.edu",
      otp: "123456",
      password: "StrongPassword!2026",
    }).success,
    true,
  );
});

test("HMAC OTP challenge cookie verification prevents tampering, email swapping, and mode confusion", () => {
  const secret = "test-server-secret";
  const email = "student@example.edu";
  const cookie = signChallenge(secret, "tok_123", email, false);
  assert.equal(verifyChallenge(secret, cookie, email, false), "tok_123");
  assert.equal(verifyChallenge(secret, cookie, email, true), null);
  assert.equal(
    verifyChallenge(secret, cookie, "other@example.edu", false),
    null,
  );
  assert.equal(verifyChallenge("wrong-key", cookie, email, false), null);
  assert.equal(
    verifyChallenge(secret, cookie.replace(/.$/, (c) => (c === "a" ? "b" : "a")), email, false),
    null,
  );
  assert.equal(verifyChallenge(secret, undefined, email, false), null);
});

test("Appwrite Auth exceptions map accurately across OTP, sign-up, password reset, and sign-in", () => {
  assert.deepEqual(
    mapAuthError(
      { action: "send-reset", email: "missing@example.edu" },
      { code: 404, type: "user_not_found" },
    ),
    { ok: true, status: 200 },
  );
  assert.equal(
    mapAuthError(
      { action: "send-otp", email: "a@example.edu" },
      { code: 429, type: "general_rate_limit_exceeded" },
    ).status,
    429,
  );
  assert.equal(
    mapAuthError(
      {
        action: "sign-up",
        email: "a@example.edu",
        password: "Password!2026",
        name: "Student",
      },
      { code: 409, type: "user_already_exists" },
    ).status,
    409,
  );
  const pwReset = mapAuthError(
    {
      action: "reset-password",
      email: "a@example.edu",
      otp: "123456",
      password: "Password!2026",
    },
    { code: 400, type: "password_personal_data", message: "Password matches email" },
  );
  assert.equal(pwReset.status, 400);
  assert.match(pwReset.error || "", /stronger password/i);

  const badOtp = mapAuthError(
    {
      action: "verify-otp",
      email: "a@example.edu",
      otp: "000000",
    },
    { code: 401, type: "user_invalid_token", message: "Invalid token" },
  );
  assert.equal(badOtp.status, 400);
  assert.match(badOtp.error || "", /Invalid or expired code/i);

  const wrongCreds = mapAuthError(
    { action: "sign-in", email: "a@example.edu", password: "wrong" },
    { code: 401, type: "user_invalid_credentials" },
  );
  assert.equal(wrongCreds.status, 401);
  assert.equal(wrongCreds.error, "Incorrect email or password. Please try again.");
  assert.equal(
    mapAuthError(
      { action: "send-otp", email: "a@example.edu" },
      { code: 401, type: "general_unauthorized_scope" },
    ).status,
    503,
  );
});
