import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(__dirname, "out");
const publicDir = path.join(__dirname, "public");
fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(publicDir, { recursive: true });

const SAMPLE_RATE = 44100;
const DURATION_SEC = 40;
const TOTAL_SAMPLES = SAMPLE_RATE * DURATION_SEC;

function readWavMono(filePath) {
  const buf = fs.readFileSync(filePath);
  let offset = 12;
  let channels = 1;
  let sampleRate = 22050;
  let bitsPerSample = 16;
  let dataStart = -1;
  let dataSize = 0;

  while (offset + 8 <= buf.length) {
    const id = buf.toString("ascii", offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    if (id === "fmt ") {
      channels = buf.readUInt16LE(offset + 10);
      sampleRate = buf.readUInt32LE(offset + 12);
      bitsPerSample = buf.readUInt16LE(offset + 22);
    } else if (id === "data") {
      dataStart = offset + 8;
      dataSize = size;
      break;
    }
    offset += 8 + size + (size % 2);
  }
  if (dataStart < 0) throw new Error(`Invalid WAV: ${filePath}`);

  const bytesPerSample = bitsPerSample / 8;
  const frameCount = Math.floor(dataSize / (bytesPerSample * channels));
  const raw = new Float32Array(frameCount);
  for (let i = 0; i < frameCount; i++) {
    let sum = 0;
    for (let ch = 0; ch < channels; ch++) {
      const pos = dataStart + (i * channels + ch) * bytesPerSample;
      if (pos + 1 < buf.length) {
        sum += buf.readInt16LE(pos) / 32768;
      }
    }
    raw[i] = sum / channels;
  }

  if (sampleRate === SAMPLE_RATE) return raw;

  // Linear resample to 44100 Hz
  const outLen = Math.floor((frameCount * SAMPLE_RATE) / sampleRate);
  const resampled = new Float32Array(outLen);
  const ratio = frameCount / outLen;
  for (let i = 0; i < outLen; i++) {
    const srcIdx = i * ratio;
    const i0 = Math.floor(srcIdx);
    const i1 = Math.min(frameCount - 1, i0 + 1);
    const t = srcIdx - i0;
    resampled[i] = raw[i0] * (1 - t) + raw[i1] * t;
  }
  return resampled;
}

function writeWavStereo(filePath, left, right) {
  const numSamples = left.length;
  const byteLength = numSamples * 4;
  const buf = Buffer.alloc(44 + byteLength);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + byteLength, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(2, 22); // Stereo
  buf.writeUInt32LE(SAMPLE_RATE, 24);
  buf.writeUInt32LE(SAMPLE_RATE * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(byteLength, 40);

  for (let i = 0; i < numSamples; i++) {
    const l = Math.max(-0.98, Math.min(0.98, left[i]));
    const r = Math.max(-0.98, Math.min(0.98, right[i]));
    buf.writeInt16LE(Math.round(l * 32767), 44 + i * 4);
    buf.writeInt16LE(Math.round(r * 32767), 46 + i * 4);
  }
  fs.writeFileSync(filePath, buf);
}

const segments = [
  { id: "s1", startSec: 0.3, maxSec: 4.5, rate: 0, text: "PointUp KTU. Your smarter way to track activity points." },
  { id: "s2", startSec: 5.25, maxSec: 6.5, rate: 1, text: "Scan certificates with AI. Automatically recognize details and calculate KTU points." },
  { id: "s3", startSec: 12.25, maxSec: 6.4, rate: 1, text: "Know what you have earned and what you need across Group One, Two, and Three." },
  { id: "s4", startSec: 19.25, maxSec: 6.5, rate: 1, text: "Connect with your faculty advisor, verify, and earn confirmed points." },
  { id: "s5", startSec: 26.25, maxSec: 7.4, rate: 1, text: "Discover your next opportunity with personalized NPTEL courses, hackathons, and workshops." },
  { id: "s6", startSec: 34.2, maxSec: 5.5, rate: 0, text: "Earn, track, achieve. Start your journey today." },
];

// Generate Windows SAPI voice-over WAV files via single PowerShell process
const psLines = [
  "Add-Type -AssemblyName System.Speech",
  "$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer",
  "try { $synth.SelectVoice('Microsoft Zira Desktop') } catch {}",
  "$synth.Volume = 100",
];
for (const seg of segments) {
  const wavPath = path.join(outDir, `vo-${seg.id}.wav`).replace(/\\/g, "/");
  const escaped = seg.text.replace(/'/g, "''");
  psLines.push(`$synth.Rate = ${seg.rate}`);
  psLines.push(`$synth.SetOutputToWaveFile('${wavPath}')`);
  psLines.push(`$synth.Speak('${escaped}')`);
  psLines.push("$synth.SetOutputToNull()");
}
const psScriptPath = path.join(outDir, "tts.ps1");
fs.writeFileSync(psScriptPath, psLines.join("\n"), "utf8");
execFileSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", psScriptPath], {
  stdio: "inherit",
});

// Synthesize calm modern ambient music bed (original Cmaj9 -> Fmaj7 -> Am9 -> G6 progression)
const left = new Float32Array(TOTAL_SAMPLES);
const right = new Float32Array(TOTAL_SAMPLES);
const voMix = new Float32Array(TOTAL_SAMPLES);
const duckEnv = new Float32Array(TOTAL_SAMPLES);

// Place voiceovers and build speech activity envelope for gentle music ducking
for (const seg of segments) {
  const samples = readWavMono(path.join(outDir, `vo-${seg.id}.wav`));
  const startIdx = Math.floor(seg.startSec * SAMPLE_RATE);
  const maxSamples = Math.floor(seg.maxSec * SAMPLE_RATE);
  const len = Math.min(samples.length, maxSamples, TOTAL_SAMPLES - startIdx);
  for (let i = 0; i < len; i++) {
    const fadeIn = Math.min(1, i / 1200);
    const fadeOut = Math.min(1, (len - 1 - i) / 2200);
    const v = samples[i] * fadeIn * fadeOut;
    voMix[startIdx + i] += v;
    const absV = Math.abs(v);
    if (absV > 0.012) {
      duckEnv[startIdx + i] = 1;
    }
  }
}

// Smooth ducking envelope (~150ms attack/release)
let smoothDuck = 0;
for (let i = 0; i < TOTAL_SAMPLES; i++) {
  const target = duckEnv[i];
  const coeff = target > smoothDuck ? 0.0018 : 0.00025;
  smoothDuck += (target - smoothDuck) * coeff;
  duckEnv[i] = smoothDuck;
}

// Harmonic progression over 40s (4s per chord bar -> 10 bars cleanly covering 40s)
const chords = [
  [130.81, 261.63, 329.63, 392.0, 493.88, 587.33], // Cmaj9
  [174.61, 261.63, 349.23, 440.0, 523.25, 659.25], // Fmaj7
  [220.0, 261.63, 329.63, 493.88, 587.33, 659.25], // Am9
  [196.0, 246.94, 293.66, 392.0, 493.88, 659.25], // G6
  [130.81, 261.63, 329.63, 392.0, 493.88, 587.33],
  [174.61, 261.63, 349.23, 440.0, 523.25, 659.25],
  [146.83, 261.63, 349.23, 440.0, 523.25, 659.25], // Dm9
  [196.0, 246.94, 329.63, 392.0, 493.88, 587.33], // G13
  [174.61, 261.63, 349.23, 440.0, 523.25, 659.25],
  [130.81, 261.63, 329.63, 392.0, 493.88, 783.99], // Cmaj9 resolve
];

const sceneCues = [0.05, 5.0, 12.0, 19.0, 26.0, 34.0];
const arpNotes = [523.25, 659.25, 783.99, 987.77, 783.99, 659.25, 587.33, 659.25];

for (let i = 0; i < TOTAL_SAMPLES; i++) {
  const t = i / SAMPLE_RATE;
  const barFloat = t / 4;
  const bar = Math.min(chords.length - 1, Math.floor(barFloat));
  const barPos = barFloat - bar;
  const chord = chords[bar];
  const nextChord = chords[Math.min(chords.length - 1, bar + 1)];
  const xfade = barPos > 0.85 ? (barPos - 0.85) / 0.15 : 0;

  // Global intro/outro fade
  const masterEnv = Math.min(1, t / 0.6) * Math.min(1, (DURATION_SEC - t) / 1.4);

  // Warm ambient stereo pad + sub bass
  let padL = 0;
  let padR = 0;
  for (let n = 0; n < chord.length; n++) {
    const f = chord[n] * (1 - xfade) + nextChord[n] * xfade;
    const detune = n === 0 ? 0 : (n % 2 === 0 ? 0.0022 : -0.0022);
    const amp = n === 0 ? 0.2 : 0.075;
    const s1 = Math.sin(2 * Math.PI * f * (1 + detune) * t);
    const s2 = Math.sin(2 * Math.PI * f * (1 - detune) * t);
    padL += s1 * amp;
    padR += s2 * amp;
  }

  // Gentle 120 BPM pluck (0.5s beat)
  const beatPos = (t * 2) % 1;
  const beatIdx = Math.floor(t * 2);
  const arpFreq = arpNotes[beatIdx % arpNotes.length];
  const pluckEnv = Math.exp(-beatPos * 9) * 0.065;
  const pluck = (Math.sin(2 * Math.PI * arpFreq * t) + 0.35 * Math.sin(4 * Math.PI * arpFreq * t)) * pluckEnv;
  const pan = 0.5 + 0.35 * Math.sin(beatIdx * 1.1);

  // Soft transition crystal chime at scene boundaries
  let chime = 0;
  for (const cue of sceneCues) {
    const dt = t - cue;
    if (dt >= 0 && dt < 1.2) {
      const env = Math.exp(-dt * 4.5) * Math.min(1, dt / 0.012);
      chime +=
        (Math.sin(2 * Math.PI * 1046.5 * dt) * 0.5 +
          Math.sin(2 * Math.PI * 1567.98 * dt) * 0.35) *
        env *
        0.11;
    }
  }

  const musicGain = (0.36 - 0.16 * duckEnv[i]) * masterEnv;
  const voiceGain = 0.92 * masterEnv;

  const mixL = (padL + pluck * (1 - pan) + chime) * musicGain + voMix[i] * voiceGain;
  const mixR = (padR + pluck * pan + chime) * musicGain + voMix[i] * voiceGain;

  // Soft tanh limiter to prevent harsh peaks
  left[i] = Math.tanh(mixL * 1.05);
  right[i] = Math.tanh(mixR * 1.05);
}

const outWav = path.join(outDir, "soundtrack.wav");
const publicWav = path.join(publicDir, "soundtrack.wav");
writeWavStereo(outWav, left, right);
fs.copyFileSync(outWav, publicWav);
console.log("Generated soundtrack:", publicWav, `(${(fs.statSync(publicWav).size / 1024 / 1024).toFixed(2)} MB)`);
