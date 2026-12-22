import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const site = process.env.TEST_SITE || "http://localhost:3001";
const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
});

const errors = [];
try {
  // Desktop 2-column test
  const desktopPage = await browser.newPage({ viewport: { width: 1280, height: 820 } });
  desktopPage.on("pageerror", (e) => errors.push(e.message));
  await desktopPage.goto(`${site}/login`, { waitUntil: "domcontentloaded" });

  await desktopPage.getByText("Welcome back").first().waitFor();
  await desktopPage.getByText("See how PointUp KTU works").waitFor();

  const layout = await desktopPage.evaluate(() => {
    const videoCard = document.querySelector(".explainer-card")?.getBoundingClientRect();
    const formCard = document.querySelector(".pane.login")?.getBoundingClientRect();
    const video = document.querySelector("video.explainer-video");
    return {
      overflow: document.documentElement.scrollWidth > window.innerWidth,
      videoLeft: videoCard?.left ?? 0,
      formLeft: formCard?.left ?? 0,
      videoWidth: videoCard?.width ?? 0,
      formWidth: formCard?.width ?? 0,
      muted: video?.muted ?? false,
      poster: video?.getAttribute("poster") || "",
      hasTrack: Boolean(video?.querySelector('track[kind="captions"]')),
    };
  });

  assert.equal(layout.overflow, false, "Desktop horizontal overflow");
  assert.ok(layout.videoLeft < layout.formLeft, "Expected video on left and auth card on right on desktop");
  assert.equal(layout.muted, true, "Video must start muted");
  assert.equal(layout.poster, "/media/pointup-poster.webp");
  assert.equal(layout.hasTrack, true, "Captions track required");

  // Toggle sound, captions, replay & pause controls
  await desktopPage.getByRole("button", { name: "Unmute sound" }).click();
  assert.equal(await desktopPage.evaluate(() => document.querySelector("video")?.muted), false);
  await desktopPage.getByRole("button", { name: "Mute sound" }).click();
  assert.equal(await desktopPage.evaluate(() => document.querySelector("video")?.muted), true);

  await desktopPage.getByRole("button", { name: "Hide subtitles" }).click();
  await desktopPage.getByRole("button", { name: "Show subtitles" }).click();

  await desktopPage.getByRole("button", { name: "Replay video" }).click();

  // Verify Faculty login tab remains intact
  await desktopPage.getByRole("link", { name: "Faculty (SFA)" }).click();
  await desktopPage.getByText("Faculty Login").waitFor();

  // Mobile compact layout & visibility-pause & reduced-motion test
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
      noteText: document.querySelector(".explainer-note")?.textContent || "",
    };
  });

  assert.equal(mobileLayout.overflow, false, "Mobile horizontal overflow");
  assert.ok(mobileLayout.videoTop < mobileLayout.formTop, "Video must stack above form on mobile");
  assert.equal(mobileLayout.pausedUnderReducedMotion, true, "Must respect prefers-reduced-motion");
  assert.match(mobileLayout.noteText, /reduced-motion/i);

  assert.deepEqual(errors, [], `Unexpected page errors: ${errors.join(", ")}`);
  console.log("Desktop 2-column, mobile stacked, controls, reduced-motion, and auth flows passed!");
} finally {
  await browser.close();
}
