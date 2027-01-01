import { Hono } from "hono";
import type { Env, UserPayload } from "../types";
import { authRequired } from "../middleware/auth";
import * as settingDB from "../db/setting";

type AIApp = { Bindings: Env; Variables: { user: UserPayload } };

export const aiRoutes = new Hono<AIApp>();

type AIProviderCapability = {
  kind: "TEXT_GENERATION" | "TRANSCRIPTION";
  suggestedModel: string;
};

type AIProviderTypeInfo = {
  type: number;
  defaultEndpoint: string;
  apiKeyRequired: boolean;
  apiKeyUrl: string;
  local: boolean;
  capabilities: AIProviderCapability[];
};

// Keep this catalog aligned with usememos/memos 26.11.3 provider/ai/catalog.go.
const AI_PROVIDER_TYPES: AIProviderTypeInfo[] = [
  { type: 1, defaultEndpoint: "https://api.openai.com/v1", apiKeyRequired: true, apiKeyUrl: "https://platform.openai.com/api-keys", local: false, capabilities: [{ kind: "TEXT_GENERATION", suggestedModel: "gpt-5-mini" }, { kind: "TRANSCRIPTION", suggestedModel: "gpt-transcribe" }] },
  { type: 2, defaultEndpoint: "https://generativelanguage.googleapis.com/v1beta", apiKeyRequired: true, apiKeyUrl: "https://aistudio.google.com/apikey", local: false, capabilities: [{ kind: "TEXT_GENERATION", suggestedModel: "gemini-2.5-flash" }, { kind: "TRANSCRIPTION", suggestedModel: "gemini-2.5-flash" }] },
  { type: 3, defaultEndpoint: "https://api.anthropic.com", apiKeyRequired: true, apiKeyUrl: "https://platform.claude.com/settings/keys", local: false, capabilities: [{ kind: "TEXT_GENERATION", suggestedModel: "claude-opus-5-5" }] },
  { type: 4, defaultEndpoint: "https://api.deepseek.com", apiKeyRequired: true, apiKeyUrl: "https://platform.deepseek.com/api_keys", local: false, capabilities: [{ kind: "TEXT_GENERATION", suggestedModel: "deepseek-flash" }] },
  { type: 5, defaultEndpoint: "https://openrouter.ai/api/v1", apiKeyRequired: true, apiKeyUrl: "https://openrouter.ai/settings/keys", local: false, capabilities: [{ kind: "TEXT_GENERATION", suggestedModel: "openai/gpt-5-mini" }, { kind: "TRANSCRIPTION", suggestedModel: "" }] },
  { type: 6, defaultEndpoint: "http://localhost:11434/v1", apiKeyRequired: false, apiKeyUrl: "", local: true, capabilities: [{ kind: "TEXT_GENERATION", suggestedModel: "" }] },
  { type: 7, defaultEndpoint: "", apiKeyRequired: false, apiKeyUrl: "", local: false, capabilities: [{ kind: "TEXT_GENERATION", suggestedModel: "" }, { kind: "TRANSCRIPTION", suggestedModel: "" }] },
  { type: 8, defaultEndpoint: "", apiKeyRequired: false, apiKeyUrl: "", local: false, capabilities: [{ kind: "TEXT_GENERATION", suggestedModel: "" }] },
];

function decodeBase64Content(content: string): ArrayBuffer {
  const base64 = content.includes(",") ? content.slice(content.indexOf(",") + 1) : content;
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

aiRoutes.get("/ai/providerTypes", authRequired, (c) => {
  if (c.get("user").role !== "ADMIN") {
    return c.json({ error: "Admin only" }, 403);
  }
  return c.json({ providerTypes: AI_PROVIDER_TYPES });
});


const AI_MODEL_LIST_TIMEOUT_MS = 15_000;
const AI_MODEL_LIST_MAX_BYTES = 1_048_576;
const AI_MODEL_LIST_MAX_ITEMS = 2_000;
const AI_MODEL_LIST_MAX_PAGES = 20;

export type StoredAIProvider = {
  id?: string;
  title?: string;
  type?: number;
  endpoint?: string;
  apiKey?: string;
};

function isPrivateIPv4(hostname: string): boolean {
  const parts = hostname.split(".");
  if (parts.length !== 4 || parts.some((part) => !/^\d{1,3}$/.test(part) || Number(part) > 255)) {
    return false;
  }
  const [a, b] = parts.map(Number);
  return a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 198 && (b === 18 || b === 19));
}

function resolveAIProviderEndpoint(provider: StoredAIProvider): URL {
  const defaults: Record<number, string> = {
    1: "https://api.openai.com/v1",
    2: "https://generativelanguage.googleapis.com/v1beta",
    3: "https://api.anthropic.com",
    4: "https://api.deepseek.com",
    5: "https://openrouter.ai/api/v1",
    6: "http://localhost:11434/v1",
  };
  const customEndpoint = typeof provider.endpoint === "string" ? provider.endpoint : "";
  const rawEndpoint = (customEndpoint || defaults[Number(provider.type)] || "").trim();
  if (!rawEndpoint) {
    throw new Error("Provider endpoint is required.");
  }

  let endpoint: URL;
  try {
    endpoint = new URL(rawEndpoint);
  } catch {
    throw new Error("Provider endpoint must be a valid HTTP or HTTPS URL.");
  }

  const hostname = endpoint.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!["http:", "https:"].includes(endpoint.protocol) || !endpoint.hostname ||
      endpoint.username || endpoint.password || endpoint.search || endpoint.hash) {
    throw new Error("Provider endpoint must be an HTTP or HTTPS URL without credentials, query, or fragment.");
  }

  // Workers cannot reach an administrator's loopback/private LAN. Reject literal
  // private addresses and local-only hostnames rather than making a misleading request.
  if (hostname === "localhost" || hostname.endsWith(".localhost") ||
      hostname.endsWith(".local") || hostname.endsWith(".internal") ||
      hostname.endsWith(".test") || hostname.endsWith(".invalid") ||
      hostname === "metadata.google.internal" || hostname.includes(":") ||
      isPrivateIPv4(hostname)) {
    throw new Error("Provider endpoint must be publicly reachable from Cloudflare Workers; localhost and private network addresses are unavailable.");
  }

  if (provider.apiKey && endpoint.protocol !== "https:") {
    throw new Error("HTTPS is required when an AI provider API key is configured.");
  }

  endpoint.pathname = endpoint.pathname.replace(/\/+$/, "");
  return endpoint;
}

function providerModelsURL(provider: StoredAIProvider, endpoint: URL): URL {
  const type = Number(provider.type);
  const base = new URL(endpoint.toString());
  const basePath = base.pathname.replace(/\/+$/, "");
  if (type === 3 || type === 8) {
    base.pathname = basePath.replace(/\/v1$/i, "") + "/v1/models";
  } else {
    base.pathname = basePath + "/models";
  }
  return base;
}

async function readProviderJSON(response: Response): Promise<Record<string, any>> {
  const contentLength = Number(response.headers.get("content-length") || 0);
  if (contentLength > AI_MODEL_LIST_MAX_BYTES) {
    throw new Error("Provider model list response is too large.");
  }
  const body = await response.text();
  if (new TextEncoder().encode(body).byteLength > AI_MODEL_LIST_MAX_BYTES) {
    throw new Error("Provider model list response is too large.");
  }
  const parsed = JSON.parse(body);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Provider returned an invalid model list.");
  }
  return parsed as Record<string, any>;
}

function extractProviderModels(provider: StoredAIProvider, payload: Record<string, any>): string[] {
  const type = Number(provider.type);
  if (type === 6) {
    return Array.isArray(payload.models)
      ? payload.models.map((model: any) => typeof model?.name === "string" ? model.name : "").filter(Boolean)
      : [];
  }
  if (type === 2) {
    return Array.isArray(payload.models)
      ? payload.models
          .filter((model: any) => Array.isArray(model?.supportedGenerationMethods) && model.supportedGenerationMethods.includes("generateContent"))
          .map((model: any) => String(model.name || "").replace(/^models\//, ""))
          .filter(Boolean)
      : [];
  }
  return Array.isArray(payload.data)
    ? payload.data.map((model: any) => typeof model?.id === "string" ? model.id : "").filter(Boolean)
    : [];
}

export async function listProviderModels(provider: StoredAIProvider): Promise<string[]> {
  const endpoint = resolveAIProviderEndpoint(provider);
  const modelsURL = providerModelsURL(provider, endpoint);
  const headers = new Headers({ Accept: "application/json" });
  const apiKey = typeof provider.apiKey === "string" ? provider.apiKey : "";
  if (apiKey) {
    if (Number(provider.type) === 2) {
      headers.set("x-goog-api-key", apiKey);
    } else if (Number(provider.type) === 3 || Number(provider.type) === 8) {
      headers.set("x-api-key", apiKey);
      headers.set("anthropic-version", "2023-06-01");
    } else {
      headers.set("Authorization", "Bearer " + apiKey);
    }
  }

  const signal = AbortSignal.timeout(AI_MODEL_LIST_TIMEOUT_MS);
  const models = new Set<string>();
  let cursor = "";
  for (let page = 0; page < AI_MODEL_LIST_MAX_PAGES && models.size < AI_MODEL_LIST_MAX_ITEMS; page++) {
    const url = new URL(modelsURL.toString());
    const type = Number(provider.type);
    if (cursor) {
      if (type === 2) url.searchParams.set("pageToken", cursor);
      else if (type === 3 || type === 8) url.searchParams.set("after_id", cursor);
      else url.searchParams.set("after", cursor);
    }

    let response: Response;
    try {
      response = await fetch(url, { method: "GET", headers, redirect: "manual", signal });
    } catch (error) {
      if (signal.aborted) throw new Error("Provider model listing timed out.");
      throw new Error("Could not reach the configured AI provider.");
    }

    if (response.status >= 300 && response.status < 400) {
      throw new Error("Provider endpoint redirected the request; redirects are not followed.");
    }
    if (response.status === 404 || (response.status === 403 && type === 1)) {
      return [];
    }
    if (response.status === 401 || response.status === 403) {
      throw new Error("Provider rejected its API key or access policy.");
    }
    if (!response.ok) {
      throw new Error("Provider model listing failed (HTTP " + response.status + ").");
    }

    let payload: Record<string, any>;
    try {
      payload = await readProviderJSON(response);
    } catch {
      throw new Error("Provider returned an invalid or oversized model list.");
    }
    for (const model of extractProviderModels(provider, payload)) {
      models.add(model);
      if (models.size >= AI_MODEL_LIST_MAX_ITEMS) break;
    }

    if (type === 2) {
      cursor = typeof payload.nextPageToken === "string" ? payload.nextPageToken : "";
    } else if (type === 3 || type === 8) {
      cursor = payload.has_more && typeof payload.last_id === "string" ? payload.last_id : "";
    } else {
      cursor = payload.has_more && typeof payload.last_id === "string" ? payload.last_id : "";
    }
    if (!cursor) break;
  }

  return [...models].sort((a, b) => a.localeCompare(b));
}

aiRoutes.get("/ai/providers/:providerId/models", authRequired, async (c) => {
  if (c.get("user").role !== "ADMIN") {
    return c.json({ error: "Admin only" }, 403);
  }

  const providerId = c.req.param("providerId");
  if (!providerId || providerId.length > 128) {
    return c.json({ error: "A valid provider ID is required." }, 400);
  }

  const setting = await settingDB.getInstanceSetting(c.env.DB, "AI");
  let providers: StoredAIProvider[] = [];
  try {
    const parsed = setting ? JSON.parse(setting.value) : {};
    providers = Array.isArray(parsed.providers) ? parsed.providers : [];
  } catch {
    return c.json({ error: "AI provider settings are invalid." }, 500);
  }

  const provider = providers.find((item) => item && item.id === providerId);
  if (!provider) {
    return c.json({ error: "AI provider not found." }, 404);
  }
  if (provider.id === "cloudflare-ai" && Number(provider.type) === 1 && !provider.endpoint && provider.title === "Cloudflare Workers AI") {
    return c.json({ models: [] });
  }
  const providerType = Number(provider.type);
  if (!Number.isInteger(providerType) || providerType < 1 || providerType > 8) {
    return c.json({ error: "Unsupported AI provider type." }, 400);
  }
  const providerKey = typeof provider.apiKey === "string" ? provider.apiKey : "";
  if (providerType >= 1 && providerType <= 5 && !providerKey) {
    return c.json({ error: "This AI provider requires an API key." }, 400);
  }

  try {
    const models = await listProviderModels(provider);
    return c.json({ models });
  } catch (error) {
    const message = error instanceof Error ? error.message : "AI provider model listing failed.";
    const invalidConfiguration =
      message.includes("endpoint is required") ||
      message.includes("endpoint must be") ||
      message.includes("must be publicly reachable") ||
      message.includes("HTTPS is required");
    const status = message.includes("timed out") ? 504 : invalidConfiguration ? 400 : 502;
    return c.json({ error: message }, status);
  }
});

aiRoutes.post("/ai\\:transcribe", authRequired, async (c) => {
  const contentType = c.req.header("content-type") || "";

  if (!c.env.AI) {
    return c.json({ error: "AI binding not configured" }, 501);
  }

  let audioData: ArrayBuffer;
  let requestedLanguage = "";
  if (contentType.includes("multipart/form-data")) {
    const formData = await c.req.formData();
    const file = formData.get("file") as File | null;
    if (!file) return c.json({ error: "No audio file provided" }, 400);
    audioData = await file.arrayBuffer();
    requestedLanguage = String(formData.get("language") || "");
  } else {
    const body = await c.req.json<{ audio?: { content?: string; uri?: string; filename?: string; contentType?: string }; language?: string }>();
    const audio = body.audio;
    if (!audio?.content) {
      return c.json({ error: "No audio content provided" }, 400);
    }
    audioData = decodeBase64Content(audio.content);
    requestedLanguage = String(body.language || "");
  }

  // Get AI settings for model/language config
  let model = "@cf/openai/whisper";
  let language = requestedLanguage;
  const aiSettingRow = await settingDB.getInstanceSetting(c.env.DB, "AI");
  if (aiSettingRow) {
    try {
      const parsed = JSON.parse(aiSettingRow.value);
      if (parsed.transcription?.model) model = parsed.transcription.model;
      if (!language && parsed.transcription?.language) language = parsed.transcription.language;
    } catch {}
  }

  const payload: Record<string, unknown> = {
    audio: [...new Uint8Array(audioData)],
  };
  if (language) {
    payload.language = language;
  }

  const result = await c.env.AI.run(model as any, payload as any);

  return c.json({ text: (result as any).text || "" });
});
