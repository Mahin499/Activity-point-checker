import assert from "node:assert/strict";
const origin = new URL(process.env.TEST_SITE || "http://localhost:3001").origin;
const get = (path) => fetch(origin + path, { redirect: "manual" });
const post = (path, body = {}, source = origin) =>
  fetch(origin + "/api/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: source },
    body: JSON.stringify(body),
  });
const root = await get("/");
assert.ok(
  root.headers.get("location")?.includes("/login") ||
    /NEXT_REDIRECT;replace;\/login|url=\/login|APPWRITE_API_KEY/.test(await root.text()),
  "Expected authenticated route guard",
);
assert.match(await (await get("/login")).text(), /Welcome back/);
const checkerRes = await get("/event-checker");
assert.equal(checkerRes.status, 200);
assert.match(await checkerRes.text(), /Event Point Checker/);
const checkerEmpty = await post("event-checker", { whatsappText: "" });
assert.equal(checkerEmpty.status, 400);
if(process.env.NEXT_PUBLIC_APPWRITE_GOOGLE==="true"){
 const oauth=await get("/api/auth/oauth/google");
 assert.ok(oauth.headers.getSetCookie().some(s=>s.startsWith("pointup_flow=")&&/HttpOnly/i.test(s)));
 assert.ok(new URL(oauth.headers.get("location")).origin!==origin);
}
assert.equal((await get("/api/state")).status, 401);
assert.equal((await get("/api/admin/groq")).status, 401);
assert.equal((await get("/api/nptel")).status, 401);
assert.equal((await get("/api/nptel/sync")).status, 401);
assert.equal((await get("/api/nptel/course?id=noc27_cs50")).status, 401);
for (const path of [
  "state",
  "notifications",
  "nptel/sync",
  "nptel/track",
  "scan",
  "classify",
  "recommend",
  "plan",
  "discard",
])
  assert.equal((await post(path)).status, 401, path);
assert.equal(
  (await post("auth/session", {}, "https://invalid.example")).status,
  403,
);
assert.equal(
  (await post("auth/session", { action: "verify-otp", email: "a@example.com" }))
    .status,
  400,
);
assert.equal((await post("auth/session", { action: "sign-out" })).status, 200);
for (const path of [
  "/ocr/pdf.worker.min.mjs",
  "/ocr/worker.min.js",
  "/ocr/eng.traineddata.gz",
  "/media/pointup-explainer.mp4",
  "/media/pointup-explainer.webm",
  "/media/pointup-poster.webp",
  "/media/pointup-subtitles.vtt",
  "/sw.js",
  "/manifest.webmanifest",
]) {
  const r = await get(path);
  assert.equal(r.status, 200, path);
  await r.body.cancel();
}
console.log(
  "Session guard, API permissions, OTP input, logout endpoint and offline assets passed on",
  origin,
);
