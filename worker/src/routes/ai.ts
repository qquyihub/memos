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
