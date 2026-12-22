import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  BUSY_MESSAGE,
  createGroqManager,
  GroqServiceError,
} from "../lib/groq-manager";

test("Primary 401/403 credential failure automatically fails over to backup key without exposing full keys", async () => {
  const seenKeys: string[] = [];
  const mgr = createGroqManager({
    keys: {
      primary: "test-primary-invalid-key-1234",
      backup_2: "test-backup-valid-key-9876",
    },
    invoker: async ({ apiKey }) => {
      seenKeys.push(apiKey);
      if (apiKey === "test-primary-invalid-key-1234") {
        throw Object.assign(new Error("Invalid API Key"), { status: 401 });
      }
      return {
        data: { choices: [{ message: { content: '{"ok":true}' } }] },
        headers: {
          "x-ratelimit-limit-requests": "30",
          "x-ratelimit-remaining-requests": "29",
          "x-ratelimit-reset-requests": "2s",
          "x-ratelimit-limit-tokens": "6000",
          "x-ratelimit-remaining-tokens": "5500",
          "x-ratelimit-reset-tokens": "5s",
        },
      };
    },
  });

  const res = await mgr.chat(
    { messages: [{ role: "user", content: "hi" }] },
    { task: "text" },
  );
  assert.equal(res.choices?.[0]?.message?.content, '{"ok":true}');
  assert.deepEqual(seenKeys, [
    "test-primary-invalid-key-1234",
    "test-backup-valid-key-9876",
  ]);

  const status = mgr.getStatus();
  assert.equal(status.primary.status, "invalid");
  assert.equal(status.backups[0].status, "active");
  assert.equal(status.backups[0].lastFour, "••••9876");
  assert.equal(status.metrics.authFailures, 1);
  assert.equal(status.metrics.successfulRequests, 1);
  assert.equal(status.quota.remainingRequests, "29");
  assert.ok(status.metrics.lastSuccessAt);
  const serialized = JSON.stringify(status);
  assert.doesNotMatch(serialized, /test-primary-invalid-key-1234/);
  assert.doesNotMatch(serialized, /test-backup-valid-key-9876/);
});

test("HTTP 429 never rotates keys, respects Retry-After with jitter, and returns busy UX message when cooldown exceeds wait budget", async () => {
  const seenKeys: string[] = [];
  const sleeps: number[] = [];
  let calls = 0;

  const mgr = createGroqManager({
    keys: {
      primary: "test-primary-key-aaaa",
      backup_2: "test-backup-key-bbbb",
    },
    maxRateLimitRetries: 2,
    maxQueueWaitMs: 5000,
    random: () => 0.5,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    invoker: async ({ apiKey }) => {
      seenKeys.push(apiKey);
      calls++;
      if (calls === 1) {
        throw Object.assign(new Error("Rate limit reached for TPM"), {
          status: 429,
          headers: {
            "retry-after": "1",
            "x-ratelimit-limit-requests": "30",
            "x-ratelimit-remaining-requests": "0",
            "x-ratelimit-remaining-tokens": "0",
          },
        });
      }
      return {
        data: { choices: [{ message: { content: "recovered" } }] },
        headers: { "x-ratelimit-remaining-requests": "28" },
      };
    },
  });

  const res = await mgr.chat(
    { messages: [{ role: "user", content: "vision prompt" }] },
    { task: "vision" },
  );
  assert.equal(res.choices?.[0]?.message?.content, "recovered");
  // Critical compliance: backup key must NEVER be rotated to on 429.
  assert.deepEqual(seenKeys, [
    "test-primary-key-aaaa",
    "test-primary-key-aaaa",
  ]);
  assert.ok(sleeps.length === 1 && sleeps[0] >= 1000);
  const st = mgr.getStatus();
  assert.equal(st.metrics.rateLimitedRequests, 1);
  assert.equal(st.quota.applicableLimit, "Tokens per minute (TPM)");

  // Long Retry-After trips cooldown and avoids repeated unsuccessful requests with exact busy UX message.
  let longCalls = 0;
  const blockedMgr = createGroqManager({
    keys: { primary: "test-primary-key-aaaa" },
    maxQueueWaitMs: 2000,
    invoker: async () => {
      longCalls++;
      throw Object.assign(new Error("Too many requests"), {
        status: 429,
        headers: { "retry-after": "45" },
      });
    },
  });
  await assert.rejects(
    () =>
      blockedMgr.chat(
        { messages: [{ role: "user", content: "scan" }] },
        { task: "vision" },
      ),
    (err: unknown) =>
      err instanceof GroqServiceError &&
      err.kind === "rate_limit" &&
      err.message === BUSY_MESSAGE,
  );
  // Second immediate call during active cooldown fails fast without hitting Groq again.
  await assert.rejects(
    () =>
      blockedMgr.chat(
        { messages: [{ role: "user", content: "scan2" }] },
        { task: "vision" },
      ),
    (err: unknown) =>
      err instanceof GroqServiceError && err.message === BUSY_MESSAGE,
  );
  assert.equal(longCalls, 1);
  assert.ok(blockedMgr.getStatus().metrics.estimatedRetryAt);
});

test("Request queue enforces bounded concurrency, deduplicates concurrent cacheKeys, and isolates vision vs lighter text models", async () => {
  let active = 0;
  let peak = 0;
  let totalCalls = 0;
  const usedModels: string[] = [];

  const mgr = createGroqManager({
    keys: { primary: "test-primary-key-cccc" },
    visionModel: "qwen/qwen3.8-27b",
    textModel: "llama-3.1-8b-instant",
    maxConcurrent: 2,
    sleep: async () => {},
    invoker: async ({ params }) => {
      totalCalls++;
      usedModels.push(String(params.model));
      if (params.model === "llama-3.1-8b-instant") {
        // Simulate text model 404 -> falls back to permitted visionModel cleanly
        throw Object.assign(new Error("Model not found"), { status: 404 });
      }
      active++;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 20));
      active--;
      return { data: { choices: [{ message: { content: "ok" } }] } };
    },
  });

  // Deduplication: 3 identical cacheKey calls execute only 1 underlying request
  await Promise.all([
    mgr.chat(
      { messages: [{ role: "user", content: "same" }] },
      { task: "vision", cacheKey: "dup-1" },
    ),
    mgr.chat(
      { messages: [{ role: "user", content: "same" }] },
      { task: "vision", cacheKey: "dup-1" },
    ),
    mgr.chat(
      { messages: [{ role: "user", content: "same" }] },
      { task: "vision", cacheKey: "dup-1" },
    ),
  ]);
  assert.equal(totalCalls, 1);

  // Bounded concurrency across 4 distinct queued calls
  await Promise.all([
    mgr.chat({ messages: [{ role: "user", content: "1" }] }, { task: "vision" }),
    mgr.chat({ messages: [{ role: "user", content: "2" }] }, { task: "vision" }),
    mgr.chat({ messages: [{ role: "user", content: "3" }] }, { task: "vision" }),
    mgr.chat({ messages: [{ role: "user", content: "4" }] }, { task: "vision" }),
  ]);
  assert.ok(peak <= 2);

  // Lightweight text task attempts textModel first before permitted fallback
  await mgr.chat(
    { messages: [{ role: "user", content: "rank" }] },
    { task: "text" },
  );
  assert.ok(usedModels.includes("llama-3.1-8b-instant"));
  assert.ok(usedModels.includes("qwen/qwen3.8-27b"));
});

test("All Groq-powered modules use centralized groq-manager instead of direct SDK instantiation", () => {
  for (const file of [
    "lib/groq.ts",
    "lib/ai.ts",
    "lib/event-search.ts",
    "lib/nptel-recommend.ts",
    "scripts/check-model.mjs",
  ]) {
    const src = readFileSync(file, "utf8");
    assert.doesNotMatch(
      src,
      /new Groq\(/,
      `${file} should route through lib/groq-manager.ts`,
    );
  }
});
