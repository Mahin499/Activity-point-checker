"use client";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, MotionConfig } from "framer-motion";
import Link from "next/link";
import { CheckCircle2, Eye, EyeOff, Loader2, Mail, ArrowLeft, Sparkles } from "lucide-react";
import { configured } from "@/lib/config";
import { Field, Logo, Setup } from "@/components/UI";
import { ExplainerVideo } from "@/components/ExplainerVideo";
import { clearAuthenticatedBrowserCaches } from "@/components/IdleTimeoutGuard";

type Mode =
  | "otp-login"
  | "password-login"
  | "register"
  | "forgot"
  | "verify"
  | "reset"
  | "success";
type Purpose = "otp-login" | "email-verify" | "recovery";

const OTP_LENGTH = 6;
const RESEND_SECONDS = 60;
const MAX_OTP_ATTEMPTS = 5;

const titles: Record<Mode, string> = {
  "otp-login": "Welcome back",
  "password-login": "Welcome back",
  register: "Create your account",
  forgot: "Reset your password",
  verify: "Verify your email",
  reset: "Set a new password",
  success: "Email verified",
};

function friendlyError(err: unknown): string {
  const msg =
    err instanceof Error
      ? err.message
      : "Something went wrong. Please try again.";
  const low = msg.toLowerCase();
  if (low.includes("expired"))
    return "This OTP has expired. Tap Resend OTP to get a new 6-digit code.";
  if (
    low.includes("invalid") &&
    (low.includes("token") || low.includes("otp") || low.includes("code"))
  )
    return "That 6-digit code is invalid. Please check your email and try again.";
  if (
    low.includes("rate limit") ||
    low.includes("too many") ||
    low.includes("wait")
  )
    return "Too many requests right now. Please wait a minute before trying again.";
  if (low.includes("not verified") || low.includes("verify your email"))
    return "Verify your email first using the 6-digit code sent to your inbox.";
  return msg;
}

async function authCall<T = { ok: true }>(
  payload: Record<string, unknown>,
): Promise<T> {
  const res = await fetch("/api/auth/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    cache: "no-store",
  });
  const data = await res.json();
  if (!res.ok) {
    const err = Error(data.error || "Please try again.") as Error & {
      verify?: boolean;
    };
    err.verify = !!data.verify;
    throw err;
  }
  return data as T;
}

export default function Login({
  faculty = false,
  timeout = false,
}: {
  faculty?: boolean;
  timeout?: boolean;
}) {
  const [mode, setMode] = useState<Mode>("password-login");
  const [purpose, setPurpose] = useState<Purpose>("otp-login");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [signedInRedirecting, setSignedInRedirecting] = useState(false);
  const [digits, setDigits] = useState<string[]>(Array(OTP_LENGTH).fill(""));
  const [countdown, setCountdown] = useState(0);
  const [attempts, setAttempts] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(
    timeout
      ? "You have been signed out due to 10 minutes of inactivity. Please sign in again to continue."
      : "",
  );
  const [isError, setIsError] = useState(timeout);
  const [needsVerify, setNeedsVerify] = useState(false);
  const [otpInvalid, setOtpInvalid] = useState(false);
  const [dark, setDark] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const boxRefs = useRef<(HTMLInputElement | null)[]>([]);
  const redirectTimer = useRef<number | null>(null);

  useEffect(() => {
    setDark(
      localStorage.getItem("appearance") === "dark" ||
        (!localStorage.getItem("appearance") &&
          matchMedia("(prefers-color-scheme:dark)").matches),
    );
    const q = new URLSearchParams(location.search);
    if (q.has("reset")) setMode("forgot");
    if (timeout || q.get("reason") === "timeout") {
      setIsError(true);
      setMessage(
        "You have been signed out due to 10 minutes of inactivity. Please sign in again to continue.",
      );
      void clearAuthenticatedBrowserCaches();
      fetch("/api/auth/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sign-out" }),
        cache: "no-store",
      }).catch(() => {});
    } else if (q.has("error")) {
      setIsError(true);
      setMessage(
        "Sign-in could not be completed. Please try again with Google or email OTP.",
      );
    }
    return () => {
      if (redirectTimer.current) window.clearTimeout(redirectTimer.current);
    };
  }, [timeout]);

  useEffect(() => {
    if (mode !== "verify") return;
    const t = window.setTimeout(() => boxRefs.current[0]?.focus(), 180);
    return () => window.clearTimeout(t);
  }, [mode]);

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = window.setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [countdown]);

  if (!configured) return <Setup />;
  const otpValue = digits.join("");

  function note(text: string, error = false) {
    setMessage(text);
    setIsError(error);
  }

  function changeMode(next: Mode) {
    setMode(next);
    note("");
    setNeedsVerify(false);
    setPassword("");
    setConfirm("");
    setShowPassword(false);
    setShowConfirm(false);
    setSignedInRedirecting(false);
    setOtpInvalid(false);
    setAttempts(0);
    if (next !== "verify") setDigits(Array(OTP_LENGTH).fill(""));
  }

  async function goToVerify(
    nextPurpose: Purpose,
    cleanEmail: string,
    msg: string,
  ) {
    setEmail(cleanEmail);
    setPurpose(nextPurpose);
    setNeedsVerify(false);
    setDigits(Array(OTP_LENGTH).fill(""));
    setAttempts(0);
    setCountdown(RESEND_SECONDS);
    setMode("verify");
    note(msg);
  }

  async function sendVerificationCode() {
    if (busy) return;
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) return;
    setBusy(true);
    note("");
    try {
      await authCall({ action: "resend-verification", email: cleanEmail });
      await goToVerify(
        "email-verify",
        cleanEmail,
        "We sent a 6-digit verification code to your email.",
      );
    } catch (err) {
      note(friendlyError(err), true);
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    note("");
    setOtpInvalid(false);
    const cleanEmail = email.trim().toLowerCase();
    try {
      if (mode === "otp-login") {
        await authCall({
          action: faculty ? "faculty-otp" : "send-otp",
          email: cleanEmail,
        });
        await goToVerify(
          "otp-login",
          cleanEmail,
          "If an account is eligible, we sent a 6-digit code to your email.",
        );
        return;
      }

      if (mode === "register") {
        if (faculty) {
          await authCall({ action: "register-faculty", email: cleanEmail });
          await goToVerify(
            "email-verify",
            cleanEmail,
            "Enter your code to continue to the faculty details form.",
          );
          return;
        }
        if (!name.trim()) throw Error("Enter your full name.");
        await authCall({
          action: "sign-up",
          email: cleanEmail,
          password,
          name: name.trim(),
        });
        await goToVerify(
          "email-verify",
          cleanEmail,
          "We sent a 6-digit verification code to your email.",
        );
        return;
      }

      if (mode === "forgot") {
        await authCall({ action: "send-reset", email: cleanEmail });
        await goToVerify(
          "recovery",
          cleanEmail,
          "If an account exists for this email, we sent a 6-digit recovery code.",
        );
        return;
      }

      if (mode === "verify") {
        if (attempts >= MAX_OTP_ATTEMPTS) {
          setOtpInvalid(true);
          throw Error(
            "Too many incorrect attempts. Tap Resend OTP to get a fresh code.",
          );
        }
        if (!/^\d{6}$/.test(otpValue)) {
          setOtpInvalid(true);
          throw Error("Enter all 6 digits from your email.");
        }
        try {
          if (purpose === "recovery") {
            setMode("reset");
            note("Enter your new password to complete verification.");
            return;
          }
          if (purpose === "email-verify") {
            const verifyRes = await authCall<{ ok: true; redirect?: string }>({
              action: "verify-email",
              ...(!faculty && password ? { password } : {}),
              email: cleanEmail,
              otp: otpValue,
            });
            setPassword("");
            setDigits(Array(OTP_LENGTH).fill(""));
            setAttempts(0);
            setMode("success");
            redirectTimer.current = window.setTimeout(() => {
              location.replace(verifyRes.redirect || (faculty ? "/faculty" : "/"));
            }, 900);
            return;
          } else {
            const otpRes = await authCall<{ ok: true; redirect?: string }>({
              action: "verify-otp",
              email: cleanEmail,
              otp: otpValue,
            });
            setPassword("");
            setDigits(Array(OTP_LENGTH).fill(""));
            setAttempts(0);
            setMode("success");
            redirectTimer.current = window.setTimeout(() => {
              location.replace(otpRes.redirect || (faculty ? "/faculty" : "/"));
            }, 900);
            return;
          }
        } catch (err) {
          setAttempts((a) => a + 1);
          setOtpInvalid(true);
          throw err;
        }
      }

      if (mode === "password-login") {
        if (faculty && /^SFA-[a-z0-9]+$/i.test(password))
          throw Error(
            "Use your account password. SFA codes only link students.",
          );
        const signInRes = await authCall<{
          ok: true;
          role?: string;
          redirect?: string;
        }>({
          action: "sign-in",
          email: cleanEmail,
          password,
          portal: faculty ? "faculty" : "student",
        });
        // Preserve form inputs in DOM during navigation and notify browser PasswordCredential API when available
        try {
          const PasswordCred = (
            window as unknown as {
              PasswordCredential?: new (form: HTMLFormElement) => Credential;
            }
          ).PasswordCredential;
          if (PasswordCred && formRef.current && navigator.credentials?.store) {
            void navigator.credentials.store(new PasswordCred(formRef.current)).catch(() => {});
          }
        } catch {
          // Ignore unsupported browser PasswordCredential API
        }
        setSignedInRedirecting(true);
        note("Signed in. Opening your workspace…");
        redirectTimer.current = window.setTimeout(() => {
          location.replace(signInRes.redirect || (faculty ? "/faculty" : "/"));
        }, 350);
        return;
      }

      if (mode === "reset") {
        if (password !== confirm) throw Error("Passwords do not match.");
        await authCall({
          action: "reset-password",
          password,
          email: cleanEmail,
          otp: otpValue,
        });
        setDigits(Array(OTP_LENGTH).fill(""));
        setMode("success");
        redirectTimer.current = window.setTimeout(() => {
          location.replace("/login");
        }, 900);
      }
    } catch (err) {
      if ((err as { verify?: boolean }).verify) setNeedsVerify(true);
      note(friendlyError(err), true);
    } finally {
      setBusy(false);
    }
  }

  function handleGoogle() {
    setBusy(true);
    note("");
    location.assign(new URL("/api/auth/oauth/google", location.origin).href);
  }

  async function handleResend() {
    if (countdown > 0 || busy) return;
    setBusy(true);
    note("");
    setOtpInvalid(false);
    try {
      if (purpose === "recovery")
        await authCall({ action: "send-reset", email });
      else if (purpose === "email-verify")
        await authCall({ action: "resend-verification", email });
      else
        await authCall({ action: faculty ? "faculty-otp" : "send-otp", email });
      setDigits(Array(OTP_LENGTH).fill(""));
      setAttempts(0);
      setCountdown(RESEND_SECONDS);
      boxRefs.current[0]?.focus();
      note("A new 6-digit code has been sent to your email.");
    } catch (err) {
      if ((err as { verify?: boolean }).verify) setNeedsVerify(true);
      note(friendlyError(err), true);
    } finally {
      setBusy(false);
    }
  }

  function updateDigit(index: number, raw: string) {
    setOtpInvalid(false);
    if (isError) note("");
    const clean = raw.replace(/\D/g, "");
    if (!clean) {
      setDigits((prev) => {
        const next = [...prev];
        next[index] = "";
        return next;
      });
      return;
    }
    if (clean.length > 1) {
      const next = Array(OTP_LENGTH).fill("");
      const spread = clean.slice(0, OTP_LENGTH).split("");
      spread.forEach((ch, i) => {
        next[i] = ch;
      });
      setDigits(next);
      boxRefs.current[Math.min(spread.length, OTP_LENGTH - 1)]?.focus();
      return;
    }
    setDigits((prev) => {
      const next = [...prev];
      next[index] = clean;
      return next;
    });
    if (index < OTP_LENGTH - 1) boxRefs.current[index + 1]?.focus();
  }

  function handleKeyDown(
    index: number,
    e: React.KeyboardEvent<HTMLInputElement>,
  ) {
    if (e.key === "Backspace" && !digits[index] && index > 0) {
      boxRefs.current[index - 1]?.focus();
    } else if (e.key === "ArrowLeft" && index > 0) {
      boxRefs.current[index - 1]?.focus();
    } else if (e.key === "ArrowRight" && index < OTP_LENGTH - 1) {
      boxRefs.current[index + 1]?.focus();
    }
  }

  function handlePaste(e: React.ClipboardEvent<HTMLInputElement>) {
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "");
    if (!pasted) return;
    e.preventDefault();
    setOtpInvalid(false);
    if (isError) note("");
    const next = Array(OTP_LENGTH).fill("");
    pasted
      .slice(0, OTP_LENGTH)
      .split("")
      .forEach((ch, i) => {
        next[i] = ch;
      });
    setDigits(next);
    boxRefs.current[Math.min(pasted.length, OTP_LENGTH) - 1]?.focus();
  }

  function changeEmail() {
    setPassword("");
    setShowPassword(false);
    setShowConfirm(false);
    setDigits(Array(OTP_LENGTH).fill(""));
    setOtpInvalid(false);
    setAttempts(0);
    note("");
    setMode(
      purpose === "email-verify"
        ? "register"
        : purpose === "recovery"
          ? "forgot"
          : "otp-login",
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <main className="center login-layout" data-dark={dark}>
        <div className="login-topbar">
          <Link href="/event-checker" className="event-checker-cta">
            <Sparkles size={16} />
            Check Event Points
          </Link>
        </div>
        <div className="login-shell">
          <form
            ref={formRef}
            className="glass pane stack login"
            method="post"
            action={faculty ? "/login?faculty=1" : "/login"}
            autoComplete="on"
            onSubmit={handleSubmit}
          >
          <Logo />
          <AnimatePresence mode="wait" initial={false}>
            {mode === "success" ? (
              <motion.div
                key="success"
                className="otp-success"
                initial={{ opacity: 0, scale: 0.92 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
                transition={{ type: "spring", damping: 22, stiffness: 280 }}
              >
                <motion.div
                  className="otp-check"
                  initial={{ scale: 0.5, rotate: -15 }}
                  animate={{ scale: 1, rotate: 0 }}
                  transition={{
                    type: "spring",
                    damping: 16,
                    stiffness: 260,
                    delay: 0.05,
                  }}
                >
                  <CheckCircle2 size={36} strokeWidth={2.2} />
                </motion.div>
                <h1>
                  {purpose === "recovery" ? "Password updated" : "Verified"}
                </h1>
                <p>
                  {purpose === "email-verify"
                    ? faculty
                      ? "Opening your faculty registration…"
                      : "Setting up your student profile…"
                    : purpose === "recovery"
                      ? "Returning to sign in…"
                      : faculty
                        ? "Checking your account status…"
                        : "Opening your PointUp dashboard…"}
                </p>
              </motion.div>
            ) : (
              <motion.div
                key={mode}
                className="stack"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2 }}
              >
                {(mode.endsWith("-login") || mode === "register") && (
                  <nav aria-label="Account type" className="account-types">
                    <a
                      href="/login"
                      aria-current={!faculty ? "page" : undefined}
                    >
                      Student
                    </a>
                    <a
                      href="/login?faculty=1"
                      aria-current={faculty ? "page" : undefined}
                    >
                      Faculty (SFA)
                    </a>
                  </nav>
                )}
                <h1>
                  {faculty && mode.endsWith("-login")
                    ? "Faculty Login"
                    : faculty && mode === "register"
                      ? "Faculty registration"
                      : titles[mode]}
                </h1>
                {faculty && mode.endsWith("-login") && (
                  <p className="hint">
                    Sign in to review your application or open your faculty
                    portal. Your SFA code is for linking students only.
                  </p>
                )}
                {faculty && mode === "register" && (
                  <>
                    <span className="badge verified">
                      Step 1 of 2 · Verify email
                    </span>
                    <p>
                      Use your institutional email. After verification, enter
                      your staff details and set a password. An administrator
                      will check your appointment before activating your
                      account.
                    </p>
                  </>
                )}

                {mode === "forgot" && (
                  <p className="hint">
                    Enter your account email to receive a 6-digit code and set
                    or reset your password.
                  </p>
                )}

                {mode === "verify" ? (
                  <>
                    <p className="hint">
                      <Mail
                        size={14}
                        style={{ display: "inline", verticalAlign: "-2px" }}
                      />{" "}
                      Enter the 6-digit code sent to <b>{email}</b>
                    </p>
                    <motion.div
                      className="otp-grid"
                      role="group"
                      aria-label="6-digit verification code"
                      animate={
                        otpInvalid ? { x: [0, -8, 8, -5, 5, 0] } : { x: 0 }
                      }
                      transition={{ duration: 0.32 }}
                    >
                      {digits.map((d, i) => (
                        <input
                          key={i}
                          id={i === 0 ? "otp-code" : `otp-digit-${i + 1}`}
                          name={i === 0 ? "otp" : `otp-${i + 1}`}
                          ref={(el) => {
                            boxRefs.current[i] = el;
                          }}
                          className={
                            "otp-box" +
                            (d ? " filled" : "") +
                            (otpInvalid ? " invalid" : "")
                          }
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          maxLength={i === 0 ? OTP_LENGTH : 1}
                          autoComplete={i === 0 ? "one-time-code" : "off"}
                          aria-label={`Digit ${i + 1}`}
                          value={d}
                          onChange={(e) => updateDigit(i, e.target.value)}
                          onKeyDown={(e) => handleKeyDown(i, e)}
                          onPaste={handlePaste}
                          disabled={busy}
                        />
                      ))}
                    </motion.div>
                    <div className="otp-meta">
                      <button
                        type="button"
                        className="link"
                        disabled={busy}
                        onClick={changeEmail}
                      >
                        <ArrowLeft size={14} />
                        Change email
                      </button>
                      <button
                        type="button"
                        className="link"
                        disabled={busy || countdown > 0}
                        onClick={handleResend}
                      >
                        {countdown > 0
                          ? `Resend OTP in ${countdown}s`
                          : "Resend OTP"}
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    {mode === "register" && !faculty && (
                      <Field
                        id="register-name"
                        name="name"
                        label="Full name"
                        required
                        autoComplete="name"
                        value={name}
                        onChange={setName}
                      />
                    )}
                    {mode === "reset" && (
                      <input
                        type="email"
                        name="username"
                        autoComplete="username"
                        value={email}
                        readOnly
                        hidden
                        aria-hidden="true"
                      />
                    )}
                    {mode !== "reset" && (
                      <Field
                        id={mode === "register" ? "register-email" : "login-email"}
                        name="username"
                        type="email"
                        label="Email address"
                        required
                        inputMode="email"
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        autoComplete="username"
                        value={email}
                        onChange={setEmail}
                      />
                    )}
                    {(mode === "password-login" ||
                      mode === "reset" ||
                      (mode === "register" && !faculty)) && (
                      <label htmlFor={mode === "password-login" ? "login-password" : mode === "register" ? "register-password" : "new-password"}>
                        Password
                        <div className="password-wrap">
                          <input
                            id={
                              mode === "password-login"
                                ? "login-password"
                                : mode === "register"
                                  ? "register-password"
                                  : "new-password"
                            }
                            name="password"
                            type={showPassword ? "text" : "password"}
                            autoComplete={
                              mode === "password-login"
                                ? "current-password"
                                : "new-password"
                            }
                            autoCapitalize="none"
                            autoCorrect="off"
                            spellCheck={false}
                            required
                            minLength={mode === "password-login" ? 1 : 8}
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                          />
                          <button
                            type="button"
                            className="password-toggle"
                            aria-label={showPassword ? "Hide password" : "Show password"}
                            aria-pressed={showPassword}
                            onClick={() => setShowPassword((v) => !v)}
                          >
                            {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                          </button>
                        </div>
                      </label>
                    )}
                    {mode === "reset" && (
                      <label htmlFor="confirm-password">
                        Confirm password
                        <div className="password-wrap">
                          <input
                            id="confirm-password"
                            name="confirm-password"
                            type={showConfirm ? "text" : "password"}
                            autoComplete="new-password"
                            autoCapitalize="none"
                            autoCorrect="off"
                            spellCheck={false}
                            required
                            minLength={8}
                            value={confirm}
                            onChange={(e) => setConfirm(e.target.value)}
                          />
                          <button
                            type="button"
                            className="password-toggle"
                            aria-label={showConfirm ? "Hide confirm password" : "Show confirm password"}
                            aria-pressed={showConfirm}
                            onClick={() => setShowConfirm((v) => !v)}
                          >
                            {showConfirm ? <EyeOff size={18} /> : <Eye size={18} />}
                          </button>
                        </div>
                      </label>
                    )}
                  </>
                )}

                {message && (
                  <p role="status" className={isError ? "error" : "notice"}>
                    {message}
                  </p>
                )}

                {needsVerify && mode === "password-login" && (
                  <button
                    type="button"
                    className="secondary"
                    disabled={busy}
                    onClick={sendVerificationCode}
                  >
                    Send verification OTP
                  </button>
                )}

                <button
                  type="submit"
                  className="primary"
                  disabled={
                    busy ||
                    signedInRedirecting ||
                    (mode === "verify" &&
                      (otpValue.length < OTP_LENGTH ||
                        attempts >= MAX_OTP_ATTEMPTS))
                  }
                >
                  {busy || signedInRedirecting ? (
                    <>
                      <Loader2 className="spin" size={18} />
                      {mode === "verify"
                        ? "Verifying…"
                        : mode === "password-login"
                          ? "Signing in…"
                          : "Sending…"}
                    </>
                  ) : mode === "verify" ? (
                    "Verify OTP"
                  ) : mode === "password-login" ? (
                    "Sign In"
                  ) : mode === "reset" ? (
                    "Update password"
                  ) : (
                    "Send OTP"
                  )}
                </button>

                {(!faculty || mode !== "register") &&
                  process.env.NEXT_PUBLIC_APPWRITE_GOOGLE === "true" &&
                  ["otp-login", "password-login", "register"].includes(
                    mode,
                  ) && (
                    <button
                      type="button"
                      className="secondary"
                      disabled={busy || signedInRedirecting}
                      onClick={handleGoogle}
                    >
                      Continue with Google
                    </button>
                  )}

                <div className="flex flex-wrap justify-center gap-4">
                  {mode === "password-login" && (
                    <>
                      <button
                        type="button"
                        className="link"
                        onClick={() => changeMode("register")}
                      >
                        Register
                      </button>
                      <button
                        type="button"
                        className="link"
                        onClick={() => changeMode("otp-login")}
                      >
                        Sign in with OTP
                      </button>
                      <button
                        type="button"
                        className="link"
                        onClick={() => changeMode("forgot")}
                      >
                        Forgot password?
                      </button>
                    </>
                  )}
                  {mode === "otp-login" && (
                    <>
                      <button
                        type="button"
                        className="link"
                        onClick={() => changeMode("register")}
                      >
                        Register
                      </button>
                      <button
                        type="button"
                        className="link"
                        onClick={() => changeMode("password-login")}
                      >
                        Use password
                      </button>
                      <button
                        type="button"
                        className="link"
                        onClick={() => changeMode("forgot")}
                      >
                        Forgot password?
                      </button>
                    </>
                  )}
                  {mode === "reset" && (
                    <button
                      type="button"
                      className="link"
                      onClick={() => {
                        setOtpInvalid(false);
                        note("");
                        setMode("verify");
                      }}
                    >
                      Re-enter code
                    </button>
                  )}
                  {["register", "forgot", "reset"].includes(mode) && (
                    <button
                      type="button"
                      className="link"
                      onClick={() => changeMode("password-login")}
                    >
                      Back to sign in
                    </button>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </form>
        <ExplainerVideo />
        </div>
      </main>
    </MotionConfig>
  );
}
