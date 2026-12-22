import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const root = process.cwd();

test("explainer subtitles cover all 6 scenes from 0s to 40s cleanly", () => {
  const vttPath = path.join(root, "public", "media", "pointup-subtitles.vtt");
  assert.ok(existsSync(vttPath), "Missing WebVTT subtitle file");
  const vtt = readFileSync(vttPath, "utf8");
  assert.match(vtt, /^WEBVTT/);
  assert.match(vtt, /00:00\.000 --> 00:05\.000/);
  assert.match(vtt, /00:34\.000 --> 00:40\.000/);

  for (const phrase of [
    "Your smarter way to track activity points.",
    "Scan certificates with AI",
    "Know what you've earned and what you need",
    "Connect. Verify. Earn.",
    "Discover your next opportunity",
    "Earn. Track. Achieve.",
    "Start your journey today.",
  ]) {
    assert.ok(vtt.includes(phrase), `Missing subtitle phrase: ${phrase}`);
  }
});

test("rendered explainer MP4, WebM, and poster image exist on disk", () => {
  for (const rel of [
    "public/media/pointup-explainer.mp4",
    "public/media/pointup-explainer.webm",
    "public/media/pointup-poster.webp",
  ]) {
    const abs = path.join(root, rel);
    assert.ok(existsSync(abs), `Missing rendered asset: ${rel}`);
    assert.ok(statSync(abs).size > 10_000, `Rendered asset looks too small: ${rel}`);
  }
});

test("ExplainerVideo component uses H.264 MP4 primary, WebM fallback, looping, inline, reduced motion, and error handling", () => {
  const src = readFileSync(
    path.join(root, "components", "ExplainerVideo.tsx"),
    "utf8",
  );
  assert.match(src, /prefers-reduced-motion: reduce/);
  assert.match(src, /IntersectionObserver/);
  assert.match(src, /visibilitychange/);
  assert.match(src, /muted=\{muted\}/);
  assert.match(src, /useState\(true\)/);
  assert.match(src, /defaultMuted = true/);
  assert.match(src, /preload="metadata"/);
  assert.match(src, /autoPlay=\{!reducedMotion\}/);
  assert.match(src, /loop/);
  assert.match(src, /playsInline/);
  assert.match(src, /poster="\/media\/pointup-poster\.webp"/);
  assert.match(src, /\/media\/pointup-explainer\.mp4/);
  assert.match(src, /\/media\/pointup-explainer\.webm/);
  assert.match(src, /\/media\/pointup-subtitles\.vtt/);
  assert.match(src, /onError=\{handleMediaError\}/);
  assert.match(src, /Play Video/);
  assert.match(src, /Replay/);
  assert.match(src, /Fullscreen/);
  assert.match(src, /not officially endorsed by KTU/i);
});

test("Login page puts login form first on mobile, defaults to password login, and configures autofill", () => {
  const login = readFileSync(path.join(root, "app", "login", "Login.tsx"), "utf8");
  assert.match(login, /<ExplainerVideo \/>/);
  assert.match(login, /className="login-shell"/);
  assert.ok(
    login.indexOf("<form") < login.indexOf("<ExplainerVideo />"),
    "Login form must precede ExplainerVideo in DOM for mobile-first order",
  );
  assert.match(login, /useState<Mode>\("password-login"\)/);
  assert.match(login, /name="username"/);
  assert.match(login, /autoComplete="username"/);
  assert.match(login, /"current-password"/);
  assert.match(login, /"new-password"/);
  assert.match(login, /autoComplete=\{i === 0 \? "one-time-code" : "off"\}/);
  assert.match(login, /Show password/);
  assert.match(login, /Hide password/);
  assert.match(login, /"Sign In"/);
  assert.match(login, /Sign in with OTP/);
  assert.match(login, /Forgot password\?/);
  assert.match(login, /Faculty \(SFA\)/);
  assert.match(
    login,
    /You have been signed out due to 10 minutes of inactivity\. Please sign in again to continue\./,
  );

  const css = readFileSync(path.join(root, "app", "style.css"), "utf8");
  assert.match(css, /\.login-shell\{[^}]*grid-template-columns/);
  assert.match(css, /\.login-shell>\.explainer-card\{grid-column:1;grid-row:1\}/);
  assert.match(css, /\.login-shell>\.pane\.login\{grid-column:2;grid-row:1/);
  assert.match(css, /@media\(max-width:920px\)/);
});
