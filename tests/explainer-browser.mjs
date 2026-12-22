import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const site = process.env.TEST_SITE || "http://localhost:3001";
const channels = ["chrome", "msedge"];
let testedAny = false;

for (const channel of channels) {
  let browser;
  try {
    browser = await chromium.launch({ channel, headless: true });
  } catch {
    console.log(`Skipping unavailable browser channel: ${channel}`);
    continue;
  }
  testedAny = true;
  const errors = [];
  try {
    // Desktop 2-column & actual video playback test
    const desktopPage = await browser.newPage({ viewport: { width: 1280, height: 820 } });
    desktopPage.on("pageerror", (e) => errors.push(e.message));
    await desktopPage.goto(`${site}/login`, { waitUntil: "load" });

    await desktopPage.getByText("Welcome back").first().waitFor();
    await desktopPage.getByText("See how PointUp KTU works").waitFor();

    // Default login method must be Email + Password with exact autofill attributes and show/hide button
    const formCheck = await desktopPage.evaluate(() => {
      const form = document.querySelector("form.pane.login");
      const email = form?.querySelector('input[type="email"]');
      const pw = form?.querySelector('input[name="password"]');
      const submit = form?.querySelector('button[type="submit"]');
      return {
        method: form?.getAttribute("method") || "",
        emailName: email?.getAttribute("name") || "",
        emailAutoComplete: email?.getAttribute("autocomplete") || "",
        pwType: pw?.getAttribute("type") || "",
        pwAutoComplete: pw?.getAttribute("autocomplete") || "",
        submitText: submit?.textContent?.trim() || "",
      };
    });
    assert.equal(formCheck.method.toLowerCase(), "post");
    assert.equal(formCheck.emailName, "username");
    assert.equal(formCheck.emailAutoComplete, "username");
    assert.equal(formCheck.pwType, "password");
    assert.equal(formCheck.pwAutoComplete, "current-password");
    assert.equal(formCheck.submitText, "Sign In");

    // Verify show/hide password toggle
    await desktopPage.getByRole("button", { name: "Show password" }).click();
    assert.equal(
      await desktopPage.evaluate(() => document.querySelector('input[name="password"]')?.getAttribute("type")),
      "text",
    );
    await desktopPage.getByRole("button", { name: "Hide password" }).click();
    assert.equal(
      await desktopPage.evaluate(() => document.querySelector('input[name="password"]')?.getAttribute("type")),
      "password",
    );

    // Verify links below Sign In (Register, Sign in with OTP, Forgot password?)
    await desktopPage.getByRole("button", { name: "Register", exact: true }).waitFor();
    await desktopPage.getByRole("button", { name: "Sign in with OTP", exact: true }).waitFor();
    await desktopPage.getByRole("button", { name: "Forgot password?", exact: true }).waitFor();

    // Wait for real non-zero playback time progression (> 1.1s) and hydrated duration label
    await desktopPage.waitForFunction(() => {
      const v = document.querySelector("video.explainer-video");
      const lbl = document.querySelector(".explainer-time")?.textContent || "";
      return v && !v.paused && v.currentTime > 1.1 && v.readyState >= 3 && !v.error && !lbl.endsWith("/ 0:00");
    }, undefined, { timeout: 15000 });

    const layout = await desktopPage.evaluate(() => {
      const videoCard = document.querySelector(".explainer-card")?.getBoundingClientRect();
      const formCard = document.querySelector(".pane.login")?.getBoundingClientRect();
      const video = document.querySelector("video.explainer-video");
      return {
        overflow: document.documentElement.scrollWidth > window.innerWidth,
        videoLeft: videoCard?.left ?? 0,
        formLeft: formCard?.left ?? 0,
        currentSrc: video?.currentSrc || "",
        currentTime: video?.currentTime ?? 0,
        duration: video?.duration ?? 0,
        videoWidth: video?.videoWidth ?? 0,
        videoHeight: video?.videoHeight ?? 0,
        muted: video?.muted ?? false,
        loop: video?.loop ?? false,
        playsInline: video?.playsInline ?? false,
        poster: video?.getAttribute("poster") || "",
        hasTrack: Boolean(video?.querySelector('track[kind="captions"]')),
        timeLabel: document.querySelector(".explainer-time")?.textContent || "",
      };
    });

    assert.equal(layout.overflow, false, `[${channel}] Desktop horizontal overflow`);
    assert.ok(layout.videoLeft < layout.formLeft, `[${channel}] Expected video on left and auth card on right`);
    assert.match(layout.currentSrc, /pointup-explainer\.mp4$/);
    assert.equal(layout.videoWidth, 1920);
    assert.equal(layout.videoHeight, 1080);
    assert.ok(layout.currentTime > 1.0);
    assert.ok(layout.duration >= 39);
    assert.equal(layout.muted, true);
    assert.equal(layout.loop, true);
    assert.equal(layout.playsInline, true);
    assert.equal(layout.poster, "/media/pointup-poster.webp");
    assert.equal(layout.hasTrack, true);
    assert.doesNotMatch(layout.timeLabel, /^0:00 \/ 0:00$/);

    // Pause, Play, Seek, Mute/Unmute, Captions, Replay
    await desktopPage.getByRole("button", { name: "Pause video", exact: true }).click();
    assert.equal(await desktopPage.evaluate(() => document.querySelector("video")?.paused), true);
    await desktopPage.getByRole("button", { name: "Play video", exact: true }).click();
    assert.equal(await desktopPage.evaluate(() => document.querySelector("video")?.paused), false);

    await desktopPage.evaluate(() => {
      const range = document.querySelector('.explainer-scrubber input[type="range"]');
      if (range) {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
        setter.call(range, "15");
        range.dispatchEvent(new Event("input", { bubbles: true }));
        range.dispatchEvent(new Event("change", { bubbles: true }));
      }
    });
    const afterSeek = await desktopPage.evaluate(() => document.querySelector("video")?.currentTime ?? 0);
    assert.ok(afterSeek >= 14);

    await desktopPage.getByRole("button", { name: "Unmute sound" }).click();
    assert.equal(await desktopPage.evaluate(() => document.querySelector("video")?.muted), false);
    await desktopPage.getByRole("button", { name: "Mute sound" }).click();
    assert.equal(await desktopPage.evaluate(() => document.querySelector("video")?.muted), true);

    await desktopPage.getByRole("button", { name: "Hide subtitles" }).click();
    await desktopPage.getByRole("button", { name: "Show subtitles" }).click();
    await desktopPage.getByRole("button", { name: "Replay video", exact: true }).click();
    assert.ok((await desktopPage.evaluate(() => document.querySelector("video")?.currentTime ?? 99)) < 3);

    // Register, OTP, and Recovery mode autofill attributes
    await desktopPage.getByRole("button", { name: "Register", exact: true }).click();
    await desktopPage.locator('input#register-password').waitFor();
    assert.equal(
      await desktopPage.evaluate(() => document.querySelector('input#register-password')?.getAttribute("autocomplete")),
      "new-password",
    );
    await desktopPage.getByRole("button", { name: "Back to sign in", exact: true }).click();
    await desktopPage.getByRole("button", { name: "Sign in with OTP", exact: true }).click();
    await desktopPage.getByRole("button", { name: "Send OTP", exact: true }).waitFor();
    await desktopPage.getByRole("button", { name: "Use password", exact: true }).click();
    await desktopPage.getByRole("button", { name: "Forgot password?", exact: true }).click();
    await desktopPage.getByText(/Reset your password/).waitFor();

    // Timeout alert banner
    await desktopPage.goto(`${site}/login?reason=timeout`, { waitUntil: "load" });
    await desktopPage
      .getByText("You have been signed out due to 10 minutes of inactivity. Please sign in again to continue.")
      .waitFor();

    // Faculty login defaults to password login as well
    await desktopPage.getByRole("link", { name: "Faculty (SFA)" }).click();
    await desktopPage.getByText("Faculty Login").waitFor();
    await desktopPage.getByRole("button", { name: "Sign In", exact: true }).waitFor();
    await desktopPage.getByRole("button", { name: "Sign in with OTP", exact: true }).waitFor();

    // Verify Check Event Points CTA links cleanly to public /event-checker and back
    await desktopPage.getByRole("link", { name: /Check Event Points/i }).click();
    await desktopPage.waitForURL(/\/event-checker/);
    await desktopPage.getByRole("heading", { name: "Event Point Checker" }).waitFor();
    await desktopPage.getByRole("button", { name: "Analyze with AI" }).waitFor();
    await desktopPage.getByRole("link", { name: /Back to Sign In/i }).click();
    await desktopPage.waitForURL(/\/login/);

    // Mobile login-first stacked layout & reduced-motion test
    const mobileCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      reducedMotion: "reduce",
    });
    const mobilePage = await mobileCtx.newPage();
    mobilePage.on("pageerror", (e) => errors.push(e.message));
    await mobilePage.goto(`${site}/login`, { waitUntil: "load" });
    await mobilePage.getByText("Welcome back").first().waitFor();
    await mobilePage.getByText(/reduced-motion/i).waitFor();

    const mobileLayout = await mobilePage.evaluate(() => {
      const videoCard = document.querySelector(".explainer-card")?.getBoundingClientRect();
      const formCard = document.querySelector(".pane.login")?.getBoundingClientRect();
      const video = document.querySelector("video.explainer-video");
      return {
        overflow: document.documentElement.scrollWidth > window.innerWidth,
        videoTop: videoCard?.top ?? 0,
        formTop: formCard?.top ?? 0,
        pausedUnderReducedMotion: video?.paused ?? true,
        hasPlayOverlay: Boolean(document.querySelector(".explainer-center-btn")),
      };
    });

    assert.equal(mobileLayout.overflow, false, `[${channel}] Mobile horizontal overflow`);
    assert.ok(mobileLayout.formTop < mobileLayout.videoTop, `[${channel}] Login form must render above video on mobile`);
    assert.equal(mobileLayout.pausedUnderReducedMotion, true);
    assert.equal(mobileLayout.hasPlayOverlay, true);

    assert.deepEqual(errors, [], `[${channel}] Unexpected page errors: ${errors.join(", ")}`);
    console.log(`[${channel}] Mobile login-first layout, password default, autofill, controls, playback, and reduced-motion passed!`);
  } finally {
    await browser.close();
  }
}

assert.ok(testedAny, "Expected at least one Chromium browser channel (chrome or msedge) to run");
