import path from "node:path";
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { bundle } from "@remotion/bundler";
import {
  renderMedia,
  renderStill,
  selectComposition,
  ensureBrowser,
} from "@remotion/renderer";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const mediaDir = path.join(rootDir, "public", "media");
const outDir = path.join(__dirname, "out");
fs.mkdirSync(mediaDir, { recursive: true });
fs.mkdirSync(outDir, { recursive: true });

const mp4Path = path.join(mediaDir, "pointup-explainer.mp4");
const webmPath = path.join(mediaDir, "pointup-explainer.webm");
const posterPngPath = path.join(outDir, "poster.png");
const posterWebpPath = path.join(mediaDir, "pointup-poster.webp");

async function findRemotionFfmpeg() {
  const compositorBase = path.join(__dirname, "node_modules", "@remotion");
  const candidates = [];
  if (fs.existsSync(compositorBase)) {
    for (const entry of fs.readdirSync(compositorBase)) {
      if (entry.startsWith("compositor-")) {
        const exe = path.join(compositorBase, entry, "ffmpeg.exe");
        if (fs.existsSync(exe)) candidates.push(exe);
      }
    }
  }
  return candidates[0] || "ffmpeg";
}

async function main() {
  console.log("Ensuring headless browser...");
  await ensureBrowser();

  console.log("Bundling Remotion composition...");
  const serveUrl = await bundle({
    entryPoint: path.join(__dirname, "src", "index.ts"),
    publicDir: path.join(__dirname, "public"),
  });

  const composition = await selectComposition({
    serveUrl,
    id: "PointUpExplainer",
  });

  console.log(`Rendering MP4 (${composition.width}x${composition.height} @ ${composition.fps}fps, ${composition.durationInFrames} frames)...`);
  await renderMedia({
    composition,
    serveUrl,
    codec: "h264",
    audioCodec: "aac",
    audioBitrate: "128k",
    crf: 24,
    pixelFormat: "yuv420p",
    outputLocation: mp4Path,
    overwrite: true,
    ffmpegOverride: ({ type, args }) => {
      if (type === "stitcher") {
        return [...args.slice(0, -1), "-movflags", "+faststart", args[args.length - 1]];
      }
      return args;
    },
  });

  console.log("Rendering poster still...");
  await renderStill({
    composition,
    serveUrl,
    frame: 72,
    output: posterPngPath,
    imageFormat: "png",
  });

  await postProcess();
}

async function postProcess() {
  const ffmpegBin = await findRemotionFfmpeg();
  console.log("Using FFmpeg:", ffmpegBin);

  // Convert poster PNG to compact WebP using root project's sharp
  const require = createRequire(import.meta.url);
  const sharp = require(path.join(rootDir, "node_modules", "sharp"));
  await sharp(posterPngPath).webp({ quality: 86 }).toFile(posterWebpPath);

  // Normalize MP4 to broadcast BT.709 yuv420p (Main@L4.0, faststart) for universal Safari/iOS/Android/Edge/Chrome playback
  const rawMp4Path = path.join(outDir, "raw-render.mp4");
  fs.copyFileSync(mp4Path, rawMp4Path);
  execFileSync(
    ffmpegBin,
    [
      "-y",
      "-i",
      rawMp4Path,
      "-vf",
      "scale=1920:1080:in_range=pc:out_range=tv,format=yuv420p",
      "-c:v",
      "libx264",
      "-profile:v",
      "main",
      "-level:v",
      "4.0",
      "-pix_fmt",
      "yuv420p",
      "-colorspace",
      "bt709",
      "-color_trc",
      "bt709",
      "-color_primaries",
      "bt709",
      "-color_range",
      "tv",
      "-crf",
      "26",
      "-preset",
      "medium",
      "-g",
      "60",
      "-movflags",
      "+faststart",
      "-c:a",
      "aac",
      "-b:a",
      "96k",
      mp4Path,
    ],
    { stdio: "inherit" }
  );

  // Transcode clean VP9 WebM (yuv420p, no alt-ref frames for universal decoder compatibility)
  console.log("Transcoding optimized WebM (VP9 + Opus)...");
  execFileSync(
    ffmpegBin,
    [
      "-y",
      "-i",
      mp4Path,
      "-c:v",
      "libvpx-vp9",
      "-pix_fmt",
      "yuv420p",
      "-auto-alt-ref",
      "0",
      "-crf",
      "38",
      "-b:v",
      "0",
      "-deadline",
      "good",
      "-cpu-used",
      "2",
      "-c:a",
      "libopus",
      "-b:a",
      "64k",
      webmPath,
    ],
    { stdio: "inherit" }
  );

  // Extract 4 representative frame stills for visual QC
  for (const [label, ts] of [
    ["s2", "7"],
    ["s3", "15"],
    ["s4", "24"],
    ["s5", "30"],
    ["s6", "37"],
  ]) {
    execFileSync(
      ffmpegBin,
      ["-y", "-ss", ts, "-i", mp4Path, "-vframes", "1", path.join(outDir, `frame-${label}.png`)],
      { stdio: "pipe" }
    );
  }

  for (const p of [mp4Path, webmPath, posterWebpPath]) {
    const stat = fs.statSync(p);
    console.log(`${path.basename(p)}: ${(stat.size / 1024 / 1024).toFixed(2)} MB`);
  }
}

if (process.argv.includes("--post-only")) {
  postProcess().catch((err) => {
    console.error(err);
    process.exit(1);
  });
} else {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
