import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

const emailField = z.string().trim().toLowerCase().max(254).pipe(z.email());
const otpField = z
  .string()
  .trim()
  .regex(/^\d{6}$/, "Enter the 6-digit code.");
const passwordField = z
  .string()
  .min(8, "Password must be at least 8 characters.")
  .max(200);

export const authBodySchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("faculty-otp"), email: emailField }),
  z.strictObject({ action: z.literal("register-faculty"), email: emailField }),
  z.object({ action: z.literal("send-otp"), email: emailField }),
  z.object({
    action: z.literal("verify-otp"),
    email: emailField,
    otp: otpField,
    name: z.string().trim().max(120).optional(),
  }),
  z.object({
    action: z.literal("sign-up"),
    email: emailField,
    password: passwordField,
    name: z.string().trim().min(1).max(120),
  }),
  z.object({
    action: z.literal("verify-email"),
    password: passwordField.optional(),
    email: emailField,
    otp: otpField,
  }),
  z.object({ action: z.literal("resend-verification"), email: emailField }),
  z.object({
    action: z.literal("sign-in"),
    email: emailField,
    password: z.string().min(1).max(200),
    portal: z.enum(["student", "faculty"]).optional(),
  }),
  z.object({ action: z.literal("send-reset"), email: emailField }),
  z.object({
    action: z.literal("reset-password"),
    email: emailField,
    otp: otpField,
    password: passwordField,
  }),
  z.object({ action: z.literal("activity") }),
  z.object({ action: z.literal("stay-signed-in") }),
  z.object({ action: z.literal("timeout-sign-out") }),
  z.object({ action: z.literal("sign-out") }),
]);

export type AuthActionInput = z.infer<typeof authBodySchema>;

export function hmacHex(key: string, data: string) {
  return createHmac("sha256", key).update(data).digest("hex");
}

export function signChallenge(
  key: string,
  tokenId: string,
  email: string,
  recovery: boolean,
) {
  const sig = hmacHex(key, JSON.stringify([tokenId, email, recovery]));
  return `${tokenId}:${sig}`;
}

export function verifyChallenge(
  key: string,
  cookieValue: string | undefined,
  email: string,
  recovery: boolean,
): string | null {
  if (!cookieValue) return null;
  const idx = cookieValue.indexOf(":");
  if (idx <= 0) return null;
  const tokenId = cookieValue.slice(0, idx);
  const sig = cookieValue.slice(idx + 1);
  if (!tokenId || !/^[a-f0-9]{64}$/.test(sig)) return null;
  const expected = hmacHex(key, JSON.stringify([tokenId, email, recovery]));
  const a = Buffer.from(sig, "hex");
  const b = Buffer.from(expected, "hex");
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return tokenId;
}

export function mapAuthError(
  input: AuthActionInput,
  error: { code?: number; type?: string; message?: string },
): { ok?: true; error?: string; status: number } {
  const code = error.code ?? 0;
  const type = error.type ?? "";
  if (code === 429) {
    return { error: "Please wait 60 seconds and try again.", status: 429 };
  }
  if (input.action === "send-reset" && code === 404) {
    return { ok: true, status: 200 };
  }
  if (code >= 500 || type === "general_unauthorized_scope") {
    return {
      error: "Appwrite is unavailable. Check server configuration.",
      status: 503,
    };
  }
  if (
    (input.action === "sign-up" || input.action === "register-faculty") &&
    (code === 409 || type === "user_already_exists")
  ) {
    return {
      error:
        "An account with this email already exists. Sign in with OTP, password, or reset your password.",
      status: 409,
    };
  }
  if (
    (input.action === "sign-up" || input.action === "reset-password") &&
    (type.includes("password") || /password/i.test(error.message || ""))
  ) {
    return {
      error:
        "Choose a stronger password that meets policy requirements (at least 8 characters and not matching your email or name).",
      status: 400,
    };
  }
  if (input.action === "sign-in") {
    return { error: "Incorrect email or password. Please try again.", status: 401 };
  }
  if ("otp" in input) {
    return {
      error: "Invalid or expired code. Request a new code if needed.",
      status: 400,
    };
  }
  return {
    error: "Could not complete the request. Check your details and try again.",
    status: 400,
  };
}
