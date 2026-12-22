import Groq from "groq-sdk";

export const BUSY_MESSAGE =
  "AI service is temporarily busy. Your certificate has been saved and analysis will resume when capacity is available.";

export type GroqTask = "vision" | "text" | "search";

export type GroqErrorKind =
  | "missing_key"
  | "auth"
  | "rate_limit"
  | "model_unavailable"
  | "timeout"
  | "network"
  | "server"
  | "empty_response"
  | "unknown";

export type KeySlotId =
  | "primary"
  | "backup_2"
  | "backup_3"
  | "backup_4"
  | "backup_5";

export type KeyStatus = "active" | "standby" | "invalid" | "missing";

export type GroqQuotaInfo = {
  limitRequests: string;
  remainingRequests: string;
  resetRequests: string;
  limitTokens: string;
  remainingTokens: string;
  resetTokens: string;
  retryAfterSeconds: number | null;
  applicableLimit: string;
};

export type GroqKeySummary = {
  slot: KeySlotId;
  envName: string;
  label: string;
  configured: boolean;
  status: KeyStatus;
  lastFour: string;
  invalidReason?: string;
};

export type GroqStatusSnapshot = {
  primary: GroqKeySummary;
  backups: GroqKeySummary[];
  quota: GroqQuotaInfo;
  metrics: {
    successfulRequests: number;
    failedRequests: number;
    rateLimitedRequests: number;
    authFailures: number;
    queuedRequests: number;
    activeRequests: number;
    estimatedRetryAt: string | null;
    lastSuccessAt: string | null;
    lastErrorKind: GroqErrorKind | null;
    lastErrorAt: string | null;
  };
  models: {
    visionModel: string;
    textModel: string;
    searchModel: string;
  };
};

export class GroqServiceError extends Error {
  constructor(
    public readonly kind: GroqErrorKind,
    public readonly statusCode: number,
    message: string,
    public readonly options?: {
      retryAfterSeconds?: number;
      retryAt?: string;
      applicableLimit?: string;
    },
  ) {
    super(message);
    this.name = "GroqServiceError";
  }
}

type KeyEntry = {
  slot: KeySlotId;
  envName: string;
  label: string;
  rawKey: string;
  status: KeyStatus;
  invalidReason?: string;
};

export type ChatParams = {
  model?: string;
  messages: Array<Record<string, unknown>>;
  tools?: Array<Record<string, unknown>>;
  tool_choice?: string;
  reasoning_effort?: "none" | "default" | "low" | "medium" | "high";
  response_format?: { type: "json_object" | "text" };
  max_completion_tokens?: number;
  temperature?: number;
};

export type ChatCompletionPayload = {
  choices?: Array<{
    message?: {
      content?: string | null;
      executed_tools?: Array<{
        type?: string;
        arguments?: string;
        search_results?: {
          results?: Array<{ url?: string; title?: string; content?: string }>;
        };
      }>;
    };
  }>;
};

export type TransportInvoker = (args: {
  apiKey: string;
  timeoutMs: number;
  params: Record<string, unknown>;
}) => Promise<{ data: ChatCompletionPayload; headers?: Headers | Record<string, string> }>;

export type GroqManagerOptions = {
  keys?: Partial<Record<KeySlotId, string>>;
  slots?: Array<{ slot: KeySlotId; envName: string; label: string }>;
  unavailableMessage?: string;
  maxConcurrent?: number;
  baseDelayMs?: number;
  maxBackoffMs?: number;
  maxQueueWaitMs?: number;
  maxRateLimitRetries?: number;
  visionModel?: string;
  textModel?: string;
  searchModel?: string;
  invoker?: TransportInvoker;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
};

const SLOT_DEFS: Array<{ slot: KeySlotId; envName: string; label: string }> = [
  { slot: "primary", envName: "GROQ_API_KEY", label: "Primary Key" },
  { slot: "backup_2", envName: "GROQ_API_KEY_2", label: "Backup Key 2" },
  { slot: "backup_3", envName: "GROQ_API_KEY_3", label: "Backup Key 3" },
  { slot: "backup_4", envName: "GROQ_API_KEY_4", label: "Backup Key 4" },
  { slot: "backup_5", envName: "GROQ_API_KEY_5", label: "Backup Key 5" },
];

const defaultSleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

function maskLastFour(rawKey: string): string {
  const trimmed = rawKey.trim();
  if (!trimmed) return "";
  return trimmed.length <= 4 ? "••••" : `••••${trimmed.slice(-4)}`;
}

function getHeader(
  headers: Headers | Record<string, string> | undefined,
  name: string,
): string {
  if (!headers) return "";
  if (typeof (headers as Headers).get === "function") {
    return (headers as Headers).get(name) || "";
  }
  const lower = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === lower) return String(v || "");
  }
  return "";
}

export function parseRetryAfterSeconds(
  headers: Headers | Record<string, string> | undefined,
): number | null {
  const raw = getHeader(headers, "retry-after").trim();
  if (!raw) return null;
  const num = Number(raw);
  if (Number.isFinite(num) && num >= 0) return Math.ceil(num);
  const ts = Date.parse(raw);
  if (Number.isFinite(ts)) {
    const diff = Math.ceil((ts - Date.now()) / 1000);
    return diff > 0 ? diff : 1;
  }
  return null;
}

function detectApplicableLimit(
  message: string,
  headers: Headers | Record<string, string> | undefined,
): string {
  const combined = `${message} ${getHeader(headers, "x-ratelimit-remaining-requests")} ${getHeader(headers, "x-ratelimit-remaining-tokens")}`;
  if (/spending|budget|credit|billing/i.test(message)) return "Spending / quota limit";
  if (/tokens per day|tpd/i.test(message)) return "Tokens per day (TPD)";
  if (/requests per day|rpd/i.test(message)) return "Requests per day (RPD)";
  if (/tokens per minute|tpm/i.test(message) || getHeader(headers, "x-ratelimit-remaining-tokens") === "0") {
    return "Tokens per minute (TPM)";
  }
  if (/requests per minute|rpm/i.test(message) || getHeader(headers, "x-ratelimit-remaining-requests") === "0") {
    return "Requests per minute (RPM)";
  }
  if (/rate/i.test(combined)) return "Provider rate limit";
  return "Quota limit";
}

function classifyError(err: unknown): {
  kind: GroqErrorKind;
  statusCode: number;
  headers?: Headers | Record<string, string>;
  message: string;
} {
  const anyErr = err as {
    status?: number;
    statusCode?: number;
    headers?: Headers | Record<string, string>;
    message?: string;
    name?: string;
    code?: string;
  };
  const status = anyErr?.status ?? anyErr?.statusCode ?? 0;
  const msg = String(anyErr?.message || "Unknown Groq error");
  if (
    status === 401 ||
    status === 403 ||
    err instanceof Groq.AuthenticationError ||
    err instanceof Groq.PermissionDeniedError ||
    /\b(?:invalid api key|unauthorized|revoked|authentication|permission)\b/i.test(msg)
  ) {
    return { kind: "auth", statusCode: status || 401, headers: anyErr?.headers, message: msg };
  }
  if (status === 429 || err instanceof Groq.RateLimitError) {
    return { kind: "rate_limit", statusCode: 429, headers: anyErr?.headers, message: msg };
  }
  if (status === 404 || err instanceof Groq.NotFoundError) {
    return { kind: "model_unavailable", statusCode: 404, headers: anyErr?.headers, message: msg };
  }
  if (
    err instanceof Groq.APIConnectionTimeoutError ||
    anyErr?.name === "AbortError" ||
    anyErr?.code === "ETIMEDOUT" ||
    /timed?\s*out/i.test(msg)
  ) {
    return { kind: "timeout", statusCode: 504, headers: anyErr?.headers, message: msg };
  }
  if (
    err instanceof Groq.APIConnectionError ||
    anyErr?.code === "ECONNRESET" ||
    anyErr?.code === "ENOTFOUND" ||
    /fetch failed|network|connection/i.test(msg)
  ) {
    return { kind: "network", statusCode: 503, headers: anyErr?.headers, message: msg };
  }
  if (status >= 500 || err instanceof Groq.InternalServerError) {
    return { kind: "server", statusCode: status || 503, headers: anyErr?.headers, message: msg };
  }
  return { kind: "unknown", statusCode: status || 503, headers: anyErr?.headers, message: msg };
}

export function createGroqManager(opts: GroqManagerOptions = {}) {
  const sleep = opts.sleep || defaultSleep;
  const random = opts.random || Math.random;
  const maxConcurrent = Math.max(1, opts.maxConcurrent ?? 2);
  const baseDelayMs = opts.baseDelayMs ?? 450;
  const maxBackoffMs = opts.maxBackoffMs ?? 6000;
  const maxQueueWaitMs = opts.maxQueueWaitMs ?? 8000;
  const maxRateLimitRetries = opts.maxRateLimitRetries ?? 2;

  const slotDefs = opts.slots ?? SLOT_DEFS;
  const unavailableMsg = opts.unavailableMessage ?? BUSY_MESSAGE;
  const visionModel =
    opts.visionModel || process.env.GROQ_MODEL?.trim() || "qwen/qwen3.8-27b";
  const textModel =
    opts.textModel ||
    process.env.GROQ_TEXT_MODEL?.trim() ||
    "llama-3.1-8b-instant";
  const searchModel =
    opts.searchModel ||
    process.env.GROQ_SEARCH_MODEL?.trim() ||
    "openai/gpt-oss-120b";

  const invoker: TransportInvoker =
    opts.invoker ||
    (async ({ apiKey, timeoutMs, params }) => {
      const client = new Groq({
        apiKey,
        maxRetries: 0,
        timeout: timeoutMs,
      });
      const { data, response } = await client.chat.completions
        .create(params as unknown as Parameters<typeof client.chat.completions.create>[0])
        .withResponse();
      return {
        data: data as unknown as ChatCompletionPayload,
        headers: response.headers,
      };
    });

  let entries: KeyEntry[] = [];
  let initializedActive = false;

  function syncEnvKeys() {
    const resolved = slotDefs.map((def) => {
      const rawKey = (
        opts.keys
          ? opts.keys[def.slot] || ""
          : process.env[def.envName] || ""
      ).trim();
      const prev = entries.find((e) => e.slot === def.slot);
      if (prev && prev.rawKey === rawKey) return prev;
      return {
        ...def,
        rawKey,
        status: rawKey ? ("standby" as KeyStatus) : ("missing" as KeyStatus),
      } satisfies KeyEntry;
    });
    entries = resolved;
    const hasActive = entries.some((e) => e.status === "active");
    if (!hasActive || !initializedActive) {
      for (const e of entries) {
        if (e.status === "active") e.status = "standby";
      }
      const firstReady = entries.find((e) => e.status === "standby");
      if (firstReady) {
        firstReady.status = "active";
        initializedActive = true;
      }
    }
  }
  syncEnvKeys();

  const quota: GroqQuotaInfo = {
    limitRequests: "",
    remainingRequests: "",
    resetRequests: "",
    limitTokens: "",
    remainingTokens: "",
    resetTokens: "",
    retryAfterSeconds: null,
    applicableLimit: "",
  };

  const metrics = {
    successfulRequests: 0,
    failedRequests: 0,
    rateLimitedRequests: 0,
    authFailures: 0,
    queuedRequests: 0,
    activeRequests: 0,
    cooldownUntil: 0,
    lastSuccessAt: null as string | null,
    lastErrorKind: null as GroqErrorKind | null,
    lastErrorAt: null as string | null,
  };

  const inFlight = new Map<string, Promise<ChatCompletionPayload>>();
  const queue: Array<() => void> = [];

  function updateQuotaHeaders(headers: Headers | Record<string, string> | undefined) {
    if (!headers) return;
    const assign = (field: keyof Omit<GroqQuotaInfo, "retryAfterSeconds" | "applicableLimit">, h: string) => {
      const val = getHeader(headers, h);
      if (val) quota[field] = val;
    };
    assign("limitRequests", "x-ratelimit-limit-requests");
    assign("remainingRequests", "x-ratelimit-remaining-requests");
    assign("resetRequests", "x-ratelimit-reset-requests");
    assign("limitTokens", "x-ratelimit-limit-tokens");
    assign("remainingTokens", "x-ratelimit-remaining-tokens");
    assign("resetTokens", "x-ratelimit-reset-tokens");
  }

  async function acquireSlot(): Promise<void> {
    if (metrics.activeRequests < maxConcurrent) {
      metrics.activeRequests++;
      return;
    }
    metrics.queuedRequests++;
    await new Promise<void>((resolve) => {
      queue.push(() => {
        metrics.queuedRequests = Math.max(0, metrics.queuedRequests - 1);
        metrics.activeRequests++;
        resolve();
      });
    });
  }

  function releaseSlot() {
    metrics.activeRequests = Math.max(0, metrics.activeRequests - 1);
    const next = queue.shift();
    if (next) next();
  }

  function currentActiveKey(): KeyEntry | undefined {
    syncEnvKeys();
    return (
      entries.find((e) => e.status === "active") ||
      entries.find((e) => e.status === "standby")
    );
  }

  function failoverInvalidKey(failed: KeyEntry, reason: string): KeyEntry | undefined {
    failed.status = "invalid";
    failed.invalidReason = reason;
    const nextBackup = entries.find((e) => e.status === "standby" && e.rawKey);
    if (nextBackup) {
      nextBackup.status = "active";
      return nextBackup;
    }
    return undefined;
  }

  function hasUsableKey(): boolean {
    syncEnvKeys();
    return entries.some((e) => e.status === "active" || e.status === "standby");
  }

  function modelsForTask(task: GroqTask, explicitModel?: string, extraFallbacks: string[] = []) {
    if (task === "vision") {
      // Preserve vision-capable model; never downgrade image scans to text-only models.
      return [explicitModel || visionModel];
    }
    if (task === "search") {
      return Array.from(new Set([explicitModel || searchModel, ...extraFallbacks].filter(Boolean)));
    }
    return Array.from(
      new Set([explicitModel || textModel, ...extraFallbacks, visionModel].filter(Boolean)),
    );
  }

  async function runQueued(
    params: ChatParams,
    options: {
      task: GroqTask;
      timeoutMs?: number;
      fallbackModels?: string[];
    },
  ): Promise<ChatCompletionPayload> {
    await acquireSlot();
    try {
      let active = currentActiveKey();
      if (!active || !active.rawKey) {
        metrics.failedRequests++;
        metrics.lastErrorKind = "missing_key";
        metrics.lastErrorAt = new Date().toISOString();
        throw new GroqServiceError(
          "missing_key",
          503,
          opts.unavailableMessage || "AI service is not configured.",
        );
      }

      const modelList = modelsForTask(
        options.task,
        params.model,
        options.fallbackModels,
      );
      let modelIndex = 0;
      let rateRetries = 0;
      let transientRetries = 0;

      for (;;) {
        const waitMs = metrics.cooldownUntil - Date.now();
        if (waitMs > 0) {
          if (waitMs > maxQueueWaitMs) {
            metrics.failedRequests++;
            metrics.lastErrorKind = "rate_limit";
            metrics.lastErrorAt = new Date().toISOString();
            throw new GroqServiceError("rate_limit", 503, unavailableMsg, {
              retryAfterSeconds: Math.ceil(waitMs / 1000),
              retryAt: new Date(metrics.cooldownUntil).toISOString(),
              applicableLimit: quota.applicableLimit || "Rate limit",
            });
          }
          await sleep(waitMs);
          metrics.cooldownUntil = 0;
        }

        const chosenModel = modelList[modelIndex];
        try {
          const { data, headers } = await invoker({
            apiKey: active.rawKey,
            timeoutMs: options.timeoutMs ?? (options.task === "vision" ? 39000 : 25000),
            params: { ...params, model: chosenModel },
          });
          updateQuotaHeaders(headers);
          active.status = "active";
          metrics.successfulRequests++;
          metrics.lastSuccessAt = new Date().toISOString();
          quota.retryAfterSeconds = null;
          return data;
        } catch (err) {
          const info = classifyError(err);
          updateQuotaHeaders(info.headers);
          metrics.lastErrorKind = info.kind;
          metrics.lastErrorAt = new Date().toISOString();

          // Invalid/revoked credentials ONLY trigger backup key selection (never on 429).
          if (info.kind === "auth") {
            metrics.authFailures++;
            const backup = failoverInvalidKey(
              active,
              "Primary or active credential rejected/revoked",
            );
            if (backup) {
              active = backup;
              continue;
            }
            metrics.failedRequests++;
            throw new GroqServiceError(
              "auth",
              503,
              opts.unavailableMessage || "AI analysis failed. Please try again.",
            );
          }

          // Model unavailable -> try next compatible permitted model for this task.
          if (info.kind === "model_unavailable" && modelIndex + 1 < modelList.length) {
            modelIndex++;
            continue;
          }

          // Rate limited (HTTP 429): respect Retry-After, backoff + jitter, optionally switch permitted model, NEVER rotate keys.
          if (info.kind === "rate_limit") {
            metrics.rateLimitedRequests++;
            const retryAfter = parseRetryAfterSeconds(info.headers);
            const applicableLimit = detectApplicableLimit(info.message, info.headers);
            quota.retryAfterSeconds = retryAfter;
            quota.applicableLimit = applicableLimit;

            const expMs = Math.min(maxBackoffMs, baseDelayMs * 2 ** rateRetries);
            const jitterMs = Math.round(random() * Math.max(50, Math.min(250, expMs * 0.35)));
            const delayMs =
              retryAfter !== null ? retryAfter * 1000 + jitterMs : expMs + jitterMs;
            metrics.cooldownUntil = Math.max(
              metrics.cooldownUntil,
              Date.now() + delayMs,
            );

            // Switch to compatible lighter/alternate model within permitted limits before waiting long
            if (modelIndex + 1 < modelList.length && rateRetries < maxRateLimitRetries) {
              modelIndex++;
              rateRetries++;
              if (delayMs <= maxQueueWaitMs) {
                continue;
              }
            }

            if (rateRetries < maxRateLimitRetries && delayMs <= maxQueueWaitMs) {
              rateRetries++;
              continue;
            }

            metrics.failedRequests++;
            throw new GroqServiceError("rate_limit", 503, unavailableMsg, {
              retryAfterSeconds:
                retryAfter ?? Math.max(1, Math.ceil(delayMs / 1000)),
              retryAt: new Date(metrics.cooldownUntil).toISOString(),
              applicableLimit,
            });
          }

          // Transient network/timeout/5xx -> short backoff retry once
          if (
            (info.kind === "network" || info.kind === "timeout" || info.kind === "server") &&
            transientRetries < 1
          ) {
            transientRetries++;
            const jitterMs = Math.round(random() * 150);
            await sleep(Math.min(1000, baseDelayMs) + jitterMs);
            continue;
          }

          metrics.failedRequests++;
          throw new GroqServiceError(
            info.kind,
            503,
            opts.unavailableMessage
              ? unavailableMsg
              : info.kind === "model_unavailable"
                ? "AI analysis failed. Please try again."
                : BUSY_MESSAGE,
          );
        }
      }
    } finally {
      releaseSlot();
    }
  }

  async function chat(
    params: ChatParams,
    options: {
      task: GroqTask;
      timeoutMs?: number;
      cacheKey?: string;
      fallbackModels?: string[];
    },
  ): Promise<ChatCompletionPayload> {
    if (options.cacheKey) {
      const existing = inFlight.get(options.cacheKey);
      if (existing) return existing;
    }
    const promise = runQueued(params, options).finally(() => {
      if (options.cacheKey) inFlight.delete(options.cacheKey);
    });
    if (options.cacheKey) inFlight.set(options.cacheKey, promise);
    return promise;
  }

  function getStatus(): GroqStatusSnapshot {
    syncEnvKeys();
    const toSummary = (e: KeyEntry): GroqKeySummary => ({
      slot: e.slot,
      envName: e.envName,
      label: e.label,
      configured: !!e.rawKey,
      status: e.status,
      lastFour: maskLastFour(e.rawKey),
      ...(e.invalidReason ? { invalidReason: e.invalidReason } : {}),
    });
    return {
      primary: toSummary(entries[0]),
      backups: entries.slice(1).map(toSummary),
      quota: { ...quota },
      metrics: {
        successfulRequests: metrics.successfulRequests,
        failedRequests: metrics.failedRequests,
        rateLimitedRequests: metrics.rateLimitedRequests,
        authFailures: metrics.authFailures,
        queuedRequests: metrics.queuedRequests,
        activeRequests: metrics.activeRequests,
        estimatedRetryAt:
          metrics.cooldownUntil > Date.now()
            ? new Date(metrics.cooldownUntil).toISOString()
            : null,
        lastSuccessAt: metrics.lastSuccessAt,
        lastErrorKind: metrics.lastErrorKind,
        lastErrorAt: metrics.lastErrorAt,
      },
      models: {
        visionModel,
        textModel,
        searchModel,
      },
    };
  }

  async function listModels(): Promise<string[]> {
    const active = currentActiveKey();
    if (!active || !active.rawKey) return [];
    const client = new Groq({ apiKey: active.rawKey, maxRetries: 0, timeout: 10000 });
    const res = await client.models.list();
    return res.data.map((m) => m.id);
  }

  return {
    chat,
    hasUsableKey,
    getStatus,
    listModels,
    models: {
      visionModel,
      textModel,
      searchModel,
    },
  };
}

export const groqManager = createGroqManager();
export const hasGroqKey = () => groqManager.hasUsableKey();
export const getGroqStatus = () => groqManager.getStatus();
