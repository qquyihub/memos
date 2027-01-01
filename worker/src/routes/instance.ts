import { Hono } from "hono";
import type { Env, UserPayload } from "../types";
import { authOptional, authRequired } from "../middleware/auth";
import * as settingDB from "../db/setting";
import * as userDB from "../db/user";
import { getAppVersion } from "../version";
import { deleteCachedKeys, getCachedJson, putCachedJson } from "../cache";
import { getUploadPolicy } from "../storage";
import { formatUser } from "./users";
import { listProviderModels, type StoredAIProvider } from "./ai";

type InstApp = { Bindings: Env; Variables: { user: UserPayload } };

export const instanceRoutes = new Hono<InstApp>();

const PUBLIC_INSTANCE_SETTING_KEYS = new Set(["GENERAL", "MEMO_RELATED", "TAGS"]);

function getInstanceSettingKey(name: string): string {
  return settingDB.normalizeInstanceSettingName(name).split("/").pop() || "";
}

const INSTANCE_SETTING_VALUE_FIELDS: Record<string, string> = {
  GENERAL: "generalSetting",
  STORAGE: "storageSetting",
  MEMO_RELATED: "memoRelatedSetting",
  TAGS: "tagsSetting",
  NOTIFICATION: "notificationSetting",
  AI: "aiSetting",
};

function parseInstanceSettingObject(value: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function formatInstanceSetting(name: string, rawValue: string) {
  const field = INSTANCE_SETTING_VALUE_FIELDS[getInstanceSettingKey(name)];
  return {
    name,
    ...(field ? { [field]: parseInstanceSettingObject(rawValue) } : {}),
  };
}

function sanitizeAISettingValue(name: string, value: string): string {
  const key = getInstanceSettingKey(name);
  if (key !== "AI") {
    return value;
  }

  try {
    const parsed = JSON.parse(value);
    if (!parsed || typeof parsed !== "object") {
      return "{}";
    }

    const next = {
      ...parsed,
      providers: Array.isArray((parsed as { providers?: unknown[] }).providers)
        ? (parsed as { providers: Array<{ id?: string; apiKey?: string; apiKeySet?: boolean; [key: string]: unknown }> }).providers.map((provider) => {
            const storedKey = typeof provider.apiKey === "string" ? provider.apiKey : "";
            const apiKeySet = Boolean(provider.apiKeySet || storedKey);
            const apiKeyHint = storedKey.length >= 9
              ? `${storedKey.slice(0, 4)}…${storedKey.slice(-4)}`
              : apiKeySet
                ? provider.id === "cloudflare-ai" ? "built-in" : "configured"
                : "";
            return {
              ...provider,
              apiKey: "",
              apiKeySet,
              apiKeyHint,
            };
          })
        : [],
    };

    return JSON.stringify(next);
  } catch {
    return "{}";
  }
}

const AI_PROVIDER_DEFAULT_ENDPOINTS: Record<number, string> = {
  1: "https://api.openai.com/v1",
  2: "https://generativelanguage.googleapis.com/v1beta",
  3: "https://api.anthropic.com",
  4: "https://api.deepseek.com",
  5: "https://openrouter.ai/api/v1",
  6: "http://localhost:11434/v1",
};

const AI_PROVIDER_CAPABILITIES: Record<number, Set<string>> = {
  1: new Set(["TEXT_GENERATION", "TRANSCRIPTION"]),
  2: new Set(["TEXT_GENERATION", "TRANSCRIPTION"]),
  3: new Set(["TEXT_GENERATION"]),
  4: new Set(["TEXT_GENERATION"]),
  5: new Set(["TEXT_GENERATION", "TRANSCRIPTION"]),
  6: new Set(["TEXT_GENERATION"]),
  7: new Set(["TEXT_GENERATION", "TRANSCRIPTION"]),
  8: new Set(["TEXT_GENERATION"]),
};

function parseAISetting(value: string | undefined): Record<string, any> {
  try {
    const parsed = value ? JSON.parse(value) : {};
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function readAIProviderType(value: unknown): number {
  if (typeof value === "number") return value;
  if (typeof value === "string") {
    if (/^\d+$/.test(value)) return Number(value);
    const names: Record<string, number> = {
      OPENAI: 1,
      GEMINI: 2,
      ANTHROPIC: 3,
      DEEPSEEK: 4,
      OPENROUTER: 5,
      OLLAMA: 6,
      OPENAI_COMPATIBLE: 7,
      ANTHROPIC_COMPATIBLE: 8,
    };
    return names[value] ?? Number.NaN;
  }
  return Number.NaN;
}

function normalizeAIEndpoint(type: number, rawEndpoint: unknown): string {
  const endpoint = typeof rawEndpoint === "string" ? rawEndpoint.trim().replace(/\/+$/, "") : "";
  if (!endpoint && (type === 7 || type === 8)) {
    throw new Error("Provider endpoint is required for compatible provider types.");
  }
  if (endpoint) {
    let parsed: URL;
    try {
      parsed = new URL(endpoint);
    } catch {
      throw new Error("Provider endpoint must be a valid HTTP or HTTPS URL.");
    }
    if (!["http:", "https:"].includes(parsed.protocol) || !parsed.hostname ||
        parsed.username || parsed.password || parsed.search || parsed.hash) {
      throw new Error("Provider endpoint must be an HTTP or HTTPS URL without credentials, query, or fragment.");
    }
  }
  return endpoint === AI_PROVIDER_DEFAULT_ENDPOINTS[type] ? "" : endpoint;
}

function validateAIModelSelection(
  field: "transcription" | "textGeneration",
  raw: any,
  providers: StoredAIProvider[],
): Record<string, string> | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error(field + " configuration must be an object.");
  }
  const providerId = typeof (raw.providerId ?? raw.provider_id) === "string"
    ? String(raw.providerId ?? raw.provider_id).trim()
    : "";
  const model = typeof raw.model === "string" ? raw.model.trim() : "";
  if (!providerId) throw new Error(field + " provider is required.");
  if (!model || new TextEncoder().encode(model).byteLength > 256) {
    throw new Error(field + " model must be between 1 and 256 bytes.");
  }
  const provider = providers.find((item) => item.id === providerId);
  if (!provider) throw new Error(field + " references an unknown provider.");
  const capability = field === "transcription" ? "TRANSCRIPTION" : "TEXT_GENERATION";
  if (provider.id === "cloudflare-ai" && field === "textGeneration") {
    throw new Error("Cloudflare Workers AI currently supports transcription only.");
  }
  if (!AI_PROVIDER_CAPABILITIES[Number(provider.type)]?.has(capability)) {
    throw new Error("Selected AI provider does not support " + field + ".");
  }
  if (field === "transcription") {
    const language = typeof raw.language === "string" ? raw.language.trim() : "";
    const prompt = typeof raw.prompt === "string" ? raw.prompt : "";
    if (language.length > 32) throw new Error("Transcription language is too long.");
    if (new TextEncoder().encode(prompt).byteLength > 4096) throw new Error("Transcription prompt is too long.");
    return { providerId, model, language, prompt };
  }
  return { providerId, model };
}

function prepareAISettingForWrite(
  input: unknown,
  storedValue: string | undefined,
): { value: Record<string, any>; providersToCheck: StoredAIProvider[] } {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new Error("AI setting must be an object.");
  }
  const nextInput = input as Record<string, any>;
  const stored = parseAISetting(storedValue);
  const storedProviders: StoredAIProvider[] = Array.isArray(stored.providers) ? stored.providers : [];
  const storedById = new Map(storedProviders.filter((provider) => typeof provider?.id === "string").map((provider) => [provider.id!, provider]));
  const rawProviders = nextInput.providers === undefined ? storedProviders : nextInput.providers;
  if (!Array.isArray(rawProviders) || rawProviders.length > 32) {
    throw new Error("AI setting providers must be a list of at most 32 providers.");
  }

  const seen = new Set<string>();
  const providersToCheck: StoredAIProvider[] = [];
  const providers: StoredAIProvider[] = rawProviders.map((raw: any, index: number) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      throw new Error("AI provider at index " + index + " must be an object.");
    }
    const id = typeof raw.id === "string" && raw.id.trim() ? raw.id.trim() : crypto.randomUUID();
    if (id.length > 128 || seen.has(id)) throw new Error("AI provider IDs must be unique and at most 128 characters.");
    seen.add(id);
    const title = typeof raw.title === "string" ? raw.title.trim() : "";
    if (!title || title.length > 128) throw new Error("AI provider title is required and must be at most 128 characters.");
    const type = readAIProviderType(raw.type);
    if (!Number.isInteger(type) || type < 1 || type > 8) throw new Error("AI provider has an unsupported type.");
    const endpoint = normalizeAIEndpoint(type, raw.endpoint);
    const previous = storedById.get(id);
    let previousEndpoint = "";
    if (previous) {
      try {
        previousEndpoint = normalizeAIEndpoint(Number(previous.type), previous.endpoint);
      } catch {
        previousEndpoint = typeof previous.endpoint === "string" ? previous.endpoint.trim().replace(/\/+$/, "") : "";
      }
    }
    const sameConnection = !!previous && Number(previous.type) === type && previousEndpoint === endpoint;
    let apiKey = typeof raw.apiKey === "string" ? raw.apiKey.trim() : "";
    if (!apiKey && sameConnection && typeof previous?.apiKey === "string") {
      apiKey = previous.apiKey;
    }
    const isCloudflareBuiltIn = id === "cloudflare-ai" && type === 1 && endpoint === "" && title === "Cloudflare Workers AI";
    if (type >= 1 && type <= 5 && !apiKey && !isCloudflareBuiltIn) {
      throw new Error("AI provider " + title + " requires an API key.");
    }
    if (apiKey.length > 4096) throw new Error("AI provider API key is too long.");

    const provider: StoredAIProvider = { id, title, type, endpoint, apiKey };
    const previousKey = typeof previous?.apiKey === "string" ? previous.apiKey : "";
    if ((!sameConnection || previousKey !== apiKey) && !isCloudflareBuiltIn) providersToCheck.push(provider);
    return provider;
  });

  const readOptionalConfig = (camel: string, snake: string) =>
    nextInput[camel] !== undefined ? nextInput[camel] : nextInput[snake];
  const transcriptionInput = readOptionalConfig("transcription", "transcription");
  const textGenerationInput = readOptionalConfig("textGeneration", "text_generation");
  const transcription = validateAIModelSelection(
    "transcription",
    transcriptionInput === undefined
      ? (nextInput.providers === undefined ? stored.transcription : undefined)
      : transcriptionInput,
    providers,
  );
  const textGeneration = validateAIModelSelection(
    "textGeneration",
    textGenerationInput === undefined ? (stored.textGeneration ?? stored.text_generation) : textGenerationInput,
    providers,
  );

  return {
    value: {
      providers,
      ...(transcription ? { transcription } : {}),
      ...(textGeneration ? { textGeneration } : {}),
    },
    providersToCheck,
  };
}

// Get instance profile
instanceRoutes.get("/profile", authOptional, async (c) => {
  let baseProfile = await getCachedJson(c.env.CACHE, "instance:profile");
  if (!baseProfile) {
    const userCount = await userDB.countUsers(c.env.DB);
    const instanceUrl = new URL(c.req.url).origin;

    let admin = undefined;
    if (userCount > 0) {
      const adminUser = await c.env.DB.prepare(
        "SELECT * FROM user WHERE role = 'ADMIN' ORDER BY created_ts ASC LIMIT 1"
      ).first<userDB.UserRow>();
      if (adminUser) {
        admin = formatUser(adminUser, { includeEmail: true });
      }
    }

    baseProfile = {
      version: getAppVersion(c.env),
      demo: false,
      instanceUrl,
      ...(admin ? { admin } : {}),
      commit: "",
    };
    await putCachedJson(c.env.CACHE, "instance:profile", baseProfile, 600);
  }

  // AI feature readiness is safe for signed-in users to know, but provider IDs,
  // endpoints, models and credentials remain administrator-only.
  const currentUser = c.get("user");
  if (!currentUser) return c.json(baseProfile);

  const setting = await settingDB.getInstanceSetting(c.env.DB, "AI");
  let aiSetting: Record<string, any> = {};
  try {
    aiSetting = setting ? JSON.parse(setting.value) : {};
  } catch {
    aiSetting = {};
  }
  const providers: StoredAIProvider[] = Array.isArray(aiSetting.providers) ? aiSetting.providers : [];
  const ready = (config: any, capability: "TRANSCRIPTION" | "TEXT_GENERATION") => {
    const providerId = typeof config?.providerId === "string" ? config.providerId : "";
    const model = typeof config?.model === "string" ? config.model.trim() : "";
    if (!providerId || !model) return false;
    const provider = providers.find((item) => item?.id === providerId);
    if (!provider) return false;
    const type = Number(provider.type);
    const isBuiltInWorkersAI = provider.id === "cloudflare-ai" &&
      type === 1 && !provider.endpoint && provider.title === "Cloudflare Workers AI";
    const supports = capability === "TRANSCRIPTION"
      ? isBuiltInWorkersAI || [1, 2, 5, 7].includes(type)
      : Number.isInteger(type) && type >= 1 && type <= 8;
    const hasKey = isBuiltInWorkersAI || [6, 7, 8].includes(type) ||
      (typeof provider.apiKey === "string" && provider.apiKey.length > 0);
    return supports && hasKey;
  };
  const textGeneration = aiSetting.textGeneration ?? aiSetting.text_generation;
  return c.json({
    ...(baseProfile as Record<string, unknown>),
    aiFeatures: {
      transcription: ready(aiSetting.transcription, "TRANSCRIPTION"),
      tagSuggestions: ready(textGeneration, "TEXT_GENERATION"),
    },
  });
});

// Get the non-sensitive upload policy (naming template and image preprocessing)
instanceRoutes.get("/upload-config", async (c) => {
  const cached = await getCachedJson(c.env.CACHE, "instance:upload-config");
  if (cached) {
    return c.json(cached);
  }

  const policy = await getUploadPolicy(c.env.DB);
  await putCachedJson(c.env.CACHE, "instance:upload-config", policy, 300);
  return c.json(policy);
});

// Batch get instance settings
instanceRoutes.post("/settings\\:batchGet", authOptional, async (c) => {
  const currentUser = c.get("user");
  const isAdmin = currentUser?.role === "ADMIN";
  const body = await c.req.json<{ names?: string[] }>();
  const settings = [];

  for (const rawName of body.names || []) {
    const name = settingDB.normalizeInstanceSettingName(rawName);
    const key = getInstanceSettingKey(name);
    if (!PUBLIC_INSTANCE_SETTING_KEYS.has(key) && !isAdmin) {
      continue;
    }
    const setting = await settingDB.getInstanceSetting(c.env.DB, name);
    const rawValue = setting?.value ?? "{}";
    const value = key === "AI"
      ? sanitizeAISettingValue(key, rawValue)
      : PUBLIC_INSTANCE_SETTING_KEYS.has(key) && !isAdmin
        ? sanitizeAISettingValue(key, rawValue)
        : rawValue;
    settings.push(formatInstanceSetting(name, value));
  }

  return c.json({ settings });
});

// Get instance setting
instanceRoutes.get("/settings/*", authOptional, async (c) => {
  const fullPath = c.req.path;
  const name = settingDB.normalizeInstanceSettingName(fullPath.replace("/api/v1/instance/settings/", ""));
  const key = getInstanceSettingKey(name);
  const currentUser = c.get("user");
  const isAdmin = currentUser?.role === "ADMIN";
  if (!PUBLIC_INSTANCE_SETTING_KEYS.has(key) && !isAdmin) {
    return c.json({ error: "Admin only" }, 403);
  }

  const cacheKey = key === "AI" ? `instance:setting:${name}:${isAdmin ? "admin" : "public"}:safe-v1` : `instance:setting:${name}`;
  const cached = await getCachedJson(c.env.CACHE, cacheKey);
  if (cached) {
    return c.json(cached);
  }

  const setting = await settingDB.getInstanceSetting(c.env.DB, name);
  const rawValue = setting?.value ?? "{}";
  const value = key === "AI"
    ? sanitizeAISettingValue(key, rawValue)
    : PUBLIC_INSTANCE_SETTING_KEYS.has(key) && !isAdmin
      ? sanitizeAISettingValue(key, rawValue)
      : rawValue;
  const response = formatInstanceSetting(name, value);
  await putCachedJson(c.env.CACHE, cacheKey, response, 300);
  return c.json(response);
});

// Test email setting via Resend (admin only)
instanceRoutes.post("/settings/notification\\:testEmail", authRequired, async (c) => {
  const currentUser = c.get("user");
  if (currentUser.role !== "ADMIN") {
    return c.json({ error: "Admin only" }, 403);
  }

  const body = await c.req.json<{ email?: { apiKey?: string; fromEmail?: string; fromName?: string }; recipientEmail?: string }>();

  let apiKey = body.email?.apiKey;
  let fromEmail = body.email?.fromEmail;
  let fromName = body.email?.fromName;

  if (!apiKey || !fromEmail) {
    const setting = await settingDB.getInstanceSetting(c.env.DB, "NOTIFICATION");
    if (setting) {
      const parsed = JSON.parse(setting.value);
      const email = parsed.email || {};
      if (!apiKey) apiKey = email.apiKey;
      if (!fromEmail) fromEmail = email.fromEmail;
      if (!fromName) fromName = email.fromName;
    }
  }

  if (!apiKey || !fromEmail) {
    return c.json({ error: "Resend API key and from email are required" }, 400);
  }

  const recipientEmail = body.recipientEmail;
  if (!recipientEmail) {
    return c.json({ error: "Recipient email is required" }, 400);
  }

  const from = fromName ? `${fromName} <${fromEmail}>` : fromEmail;

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [recipientEmail],
      subject: "Test email from Memos",
      html: "<p>This is a test email sent from your Memos instance to verify the email configuration.</p>",
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    return c.json({ error: `Resend API error: ${err}` }, 502);
  }

  return c.json({});
});

// Update instance setting (admin only)
instanceRoutes.patch("/settings/*", authRequired, async (c) => {
  const currentUser = c.get("user");
  if (currentUser.role !== "ADMIN") {
    return c.json({ error: "Admin only" }, 403);
  }

  const fullPath = c.req.path;
  const name = settingDB.normalizeInstanceSettingName(fullPath.replace("/api/v1/instance/settings/", ""));
  const key = getInstanceSettingKey(name);
  const body = await c.req.json<Record<string, any>>();
  const settingInput = body.setting ?? body;
  const field = INSTANCE_SETTING_VALUE_FIELDS[key];
  const innerValue = (field && settingInput[field] !== undefined)
    ? settingInput[field]
    : (settingInput.value ?? {});
  let valueStr = typeof innerValue === "string" ? innerValue : JSON.stringify(innerValue);
  if (key === "AI") {
    try {
      const stored = await settingDB.getInstanceSetting(c.env.DB, "AI");
      const prepared = prepareAISettingForWrite(innerValue, stored?.value);
      for (const provider of prepared.providersToCheck) {
        await listProviderModels(provider);
      }
      valueStr = JSON.stringify(prepared.value);
    } catch (error) {
      const message = error instanceof Error ? error.message : "AI provider settings are invalid.";
      const status = message.includes("timed out") ? 504 :
        message.includes("must") || message.includes("requires") || message.includes("unsupported") ||
        message.includes("references") || message.includes("does not support") || message.includes("rejected its API key") ||
        message.includes("is required") || message.includes("HTTPS is required")
          ? 400
          : 502;
      return c.json({ error: message }, status);
    }
  }

  await settingDB.setSystemSetting(c.env.DB, name, valueStr, settingInput.description);
  const settingCacheKeys =
    key === "AI"
      ? [`instance:setting:${name}:admin`, `instance:setting:${name}:public`, `instance:setting:${name}:admin:safe-v1`, `instance:setting:${name}:public:safe-v1`]
      : [`instance:setting:${name}`];
  await deleteCachedKeys(c.env.CACHE, [
    "instance:profile",
    ...settingCacheKeys,
    ...(key === "STORAGE" ? ["instance:upload-config"] : []),
  ]);
  const responseValue = key === "AI" ? sanitizeAISettingValue(key, valueStr) : valueStr;
  return c.json(formatInstanceSetting(name, responseValue));
});

instanceRoutes.get("/stats", authRequired, async (c) => {
  const currentUser = c.get("user");
  if (currentUser.role !== "ADMIN") {
    return c.json({ error: "Admin only" }, 403);
  }

  const cached = await getCachedJson(c.env.CACHE, "instance:stats");
  if (cached) {
    return c.json(cached);
  }

  const storageRow = await c.env.DB.prepare("SELECT COALESCE(SUM(size), 0) AS total FROM attachment").first<{ total: number }>();
  const localStorageBytes = storageRow?.total ?? 0;

  let databaseSize = -1;
  try {
    const pageCountRow = await c.env.DB.prepare("PRAGMA page_count").first<{ page_count?: number; pageCount?: number }>();
    const pageSizeRow = await c.env.DB.prepare("PRAGMA page_size").first<{ page_size?: number; pageSize?: number }>();
    const pageCount = pageCountRow?.page_count ?? pageCountRow?.pageCount ?? 0;
    const pragmaPageSize = pageSizeRow?.page_size ?? pageSizeRow?.pageSize ?? 0;
    if (pageCount > 0 && pragmaPageSize > 0) {
      databaseSize = pageCount * pragmaPageSize;
    }
  } catch {
    databaseSize = -1;
  }

  const response = {
    database: {
      driver: "sqlite",
      sizeBytes: String(databaseSize),
    },
    localStorageBytes: String(localStorageBytes),
    generatedTime: new Date().toISOString(),
  };

  await putCachedJson(c.env.CACHE, "instance:stats", response, 60);
  return c.json(response);
});
