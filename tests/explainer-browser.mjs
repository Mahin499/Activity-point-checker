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
        readyState: video?.readyState ?? 0,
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
    assert.ok(layout.currentTime > 0.5, `[${channel}] Video time must advance past 0.5s`);
    assert.ok(layout.duration >= 39, `[${channel}] Duration should be ~40s`);
    assert.equal(layout.muted, true, `[${channel}] Video must start muted`);
    assert.equal(layout.loop, true, `[${channel}] Video must loop`);
    assert.equal(layout.playsInline, true, `[${channel}] Video must play inline`);
    assert.equal(layout.poster, "/media/pointup-poster.webp");
    assert.equal(layout.hasTrack, true, `[${channel}] Captions track required`);
    assert.doesNotMatch(layout.timeLabel, /^0:00 \/ 0:00$/, `[${channel}] Playback timer must not be stuck at 0:00`);

    // Pause and resume controls
    await desktopPage.getByRole("button", { name: "Pause video", exact: true }).click();
    assert.equal(await desktopPage.evaluate(() => document.querySelector("video")?.paused), true);
    await desktopPage.getByRole("button", { name: "Play video", exact: true }).click();
    assert.equal(await desktopPage.evaluate(() => document.querySelector("video")?.paused), false);

    // Seek bar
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
    assert.ok(afterSeek >= 14, `[${channel}] Expected seek to advance currentTime near 15s, got ${afterSeek}`);

    // Sound toggle, captions, replay
    await desktopPage.getByRole("button", { name: "Unmute sound" }).click();
    assert.equal(await desktopPage.evaluate(() => document.querySelector("video")?.muted), false);
    await desktopPage.getByRole("button", { name: "Mute sound" }).click();
    assert.equal(await desktopPage.evaluate(() => document.querySelector("video")?.muted), true);

    await desktopPage.getByRole("button", { name: "Hide subtitles" }).click();
    await desktopPage.getByRole("button", { name: "Show subtitles" }).click();

    await desktopPage.getByRole("button", { name: "Replay video", exact: true }).click();
    const afterReplay = await desktopPage.evaluate(() => document.querySelector("video")?.currentTime ?? 99);
    assert.ok(afterReplay < 3, `[${channel}] Expected replay to reset near 0s, got ${afterReplay}`);

    // Verify timeout redirect alert banner
    await desktopPage.goto(`${site}/login?reason=timeout`, { waitUntil: "load" });
    await desktopPage
      .getByText("You have been signed out due to 10 minutes of inactivity. Please sign in again to continue.")
      .waitFor();

    // Verify Faculty login tab remains intact
    await desktopPage.getByRole("link", { name: "Faculty (SFA)" }).click();
    await desktopPage.getByText("Faculty Login").waitFor();

    // Mobile layout, playback & reduced-motion test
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
    assert.ok(mobileLayout.videoTop < mobileLayout.formTop, `[${channel}] Video must stack above form on mobile`);
    assert.equal(mobileLayout.pausedUnderReducedMotion, true, `[${channel}] Must respect prefers-reduced-motion`);
    assert.equal(mobileLayout.hasPlayOverlay, true, `[${channel}] Prominent Play Video button required when paused`);

    assert.deepEqual(errors, [], `[${channel}] Unexpected page errors: ${errors.join(", ")}`);
    console.log(`[${channel}] Real playback (H.264 MP4), controls, seek, layout, timeout alert, and reduced-motion passed!`);
  } finally {
    await browser.close();
  }
}

assert.ok(testedAny, "Expected at least one Chromium browser channel (chrome or msedge) to run");
