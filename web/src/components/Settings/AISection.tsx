import { isEqual } from "lodash-es";
import { PlusIcon, PencilIcon, Trash2Icon, EyeIcon, EyeOffIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "react-hot-toast";
import ConfirmDialog from "@/components/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useInstance } from "@/contexts/InstanceContext";
import { InstanceSetting_Key } from "@/types/proto/api/v1/instance_service_pb";
import { aiKeys, useAIProviderModels, useAIProviderTypes } from "@/hooks/useAIQueries";
import { useTranslate } from "@/utils/i18n";
import SettingGroup from "./SettingGroup";
import SettingRow from "./SettingRow";
import SettingSection from "./SettingSection";
import TagSuggestionsPlayground from "./TagSuggestionsPlayground";
import TranscriptionPlayground from "./TranscriptionPlayground";

type LocalAIProvider = {
  id: string;
  title: string;
  type: number;
  endpoint: string;
  apiKey: string;
  apiKeySet: boolean;
  apiKeyHint: string;
};

type LocalTranscription = {
  providerId: string;
  model: string;
  language: string;
  prompt: string;
};

type AIFormState = {
  providers: LocalAIProvider[];
  transcription: LocalTranscription;
  textGeneration: { providerId: string; model: string } | null;
};

const BUILTIN_PROVIDER_ID = "cloudflare-ai";
const DEFAULT_TRANSCRIPTION_MODEL = "@cf/openai/whisper";

function providerTypeLabel(type: number, t: ReturnType<typeof useTranslate>): string {
  switch (type) {
    case 1:
      return "OpenAI";
    case 2:
      return "Google Gemini";
    case 3:
      return "Anthropic";
    case 4:
      return "DeepSeek";
    case 5:
      return "OpenRouter";
    case 6:
      return "Ollama";
    case 7:
      return t("setting.ai.provider-type-openai");
    case 8:
      return t("setting.ai.provider-type-anthropic-compatible");
    default:
      return "-";
  }
}

function toLocalProvider(provider: any): LocalAIProvider {
  return {
    id: provider.id || "",
    title: provider.title || "",
    type: Number(provider.type || 0),
    endpoint: provider.endpoint || "",
    apiKey: "",
    apiKeySet: Boolean(provider.apiKeySet),
    apiKeyHint: provider.apiKeyHint || "",
  };
}

function deriveConfig(aiSetting: any): AIFormState {
  const providers = Array.isArray(aiSetting?.providers) ? aiSetting.providers.map(toLocalProvider) : [];
  const transcription = aiSetting?.transcription;
  return {
    providers,
    transcription: {
      providerId: transcription?.providerId || "",
      model: transcription?.model || "",
      language: transcription?.language || "",
      prompt: transcription?.prompt || "",
    },
    textGeneration: aiSetting?.textGeneration
      ? { providerId: aiSetting.textGeneration.providerId || "", model: aiSetting.textGeneration.model || "" }
      : null,
  };
}

function findSpec(types: any[], type: number) {
  return types.find((item) => Number(item.type) === type);
}

function resolvedEndpoint(provider: Pick<LocalAIProvider, "type" | "endpoint">, types: any[]): string {
  return (provider.endpoint.trim() || findSpec(types, provider.type)?.defaultEndpoint || "").replace(/\/+$/, "");
}

function suggestedModel(spec: any, kind: string): string {
  return spec?.capabilities?.find((capability: any) => capability.kind === kind)?.suggestedModel || "";
}

function supports(provider: LocalAIProvider, kind: string, types: any[]): boolean {
  if (provider.id === BUILTIN_PROVIDER_ID) return kind === "TRANSCRIPTION";
  const spec = findSpec(types, provider.type);
  return types.length === 0 || Boolean(spec?.capabilities?.some((capability: any) => capability.kind === kind));
}

function newProvider(types: any[], t: ReturnType<typeof useTranslate>): LocalAIProvider {
  const first = types[0];
  return {
    id: crypto.randomUUID(),
    title: first ? providerTypeLabel(Number(first.type), t) : "OpenAI",
    type: Number(first?.type || 1),
    endpoint: "",
    apiKey: "",
    apiKeySet: false,
    apiKeyHint: "",
  };
}

const AISection = () => {
  const t = useTranslate();
  const { aiSetting: originalSetting, fetchSetting, updateSetting } = useInstance();
  const queryClient = useQueryClient();
  const { data: providerTypeData, isLoading: loadingProviderTypes, error: providerTypeError } = useAIProviderTypes();
  const providerTypes = providerTypeData?.providerTypes || [];
  const savedConfig = useRef<AIFormState>(deriveConfig(originalSetting));
  const [config, setConfig] = useState<AIFormState>(() => deriveConfig(originalSetting));
  const [editingProvider, setEditingProvider] = useState<LocalAIProvider | undefined>();
  const [draft, setDraft] = useState<LocalAIProvider | undefined>();
  const [providerError, setProviderError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<LocalAIProvider | undefined>();
  const [saving, setSaving] = useState(false);
  const [loadingSetting, setLoadingSetting] = useState(true);
  const [keyVisible, setKeyVisible] = useState(false);
  const [tryingTags, setTryingTags] = useState(false);
  const [tryingTranscription, setTryingTranscription] = useState(false);

  useEffect(() => {
    void fetchSetting(InstanceSetting_Key.AI)
      .catch((error) => {
        toast.error(error instanceof Error ? error.message : "Failed to load AI settings");
      })
      .finally(() => setLoadingSetting(false));
  }, [fetchSetting]);

  useEffect(() => {
    const next = deriveConfig(originalSetting);
    if (!isEqual(next, savedConfig.current)) {
      savedConfig.current = next;
      setConfig(next);
    }
  }, [originalSetting]);

  useEffect(() => {
    if (editingProvider) {
      setDraft({ ...editingProvider, apiKey: "" });
      setProviderError("");
      setKeyVisible(false);
    } else {
      setDraft(undefined);
    }
  }, [editingProvider]);

  const hasChanges = !isEqual(config, savedConfig.current);
  const transcriptionProvider = useMemo(
    () => config.providers.find((provider) => provider.id === config.transcription.providerId),
    [config.providers, config.transcription.providerId],
  );
  const transcriptionModels = useAIProviderModels(
    config.transcription.providerId,
    Boolean(transcriptionProvider && transcriptionProvider.id !== BUILTIN_PROVIDER_ID),
  );
  const transcriptionProviders = config.providers.filter((provider) => supports(provider, "TRANSCRIPTION", providerTypes));
  const textGenerationProvider = useMemo(
    () => config.providers.find((provider) => provider.id === config.textGeneration?.providerId),
    [config.providers, config.textGeneration?.providerId],
  );
  const textGenerationModels = useAIProviderModels(
    config.textGeneration?.providerId || "",
    Boolean(textGenerationProvider),
  );
  const textGenerationProviders = config.providers.filter((provider) => supports(provider, "TEXT_GENERATION", providerTypes));
  const isEditingProvider = Boolean(editingProvider && config.providers.some((provider) => provider.id === editingProvider.id));
  const canReuseDraftKey = Boolean(
    editingProvider?.apiKeySet && draft &&
    editingProvider.type === draft.type &&
    resolvedEndpoint(editingProvider, providerTypes) === resolvedEndpoint(draft, providerTypes),
  );
  const savedTextGeneration = savedConfig.current.textGeneration;
  const savedTextGenerationProvider = savedConfig.current.providers.find((provider) => provider.id === savedTextGeneration?.providerId);
  const currentTextGenerationProvider = config.providers.find((provider) => provider.id === savedTextGeneration?.providerId);
  const savedTranscription = savedConfig.current.transcription;
  const savedTranscriptionProvider = savedConfig.current.providers.find((provider) => provider.id === savedTranscription.providerId);
  const currentTranscriptionProvider = config.providers.find((provider) => provider.id === savedTranscription.providerId);
  const textGenerationUnsaved = !isEqual(config.textGeneration, savedTextGeneration) || !isEqual(currentTextGenerationProvider, savedTextGenerationProvider);
  const transcriptionUnsaved = !isEqual(config.transcription, savedTranscription) || !isEqual(currentTranscriptionProvider, savedTranscriptionProvider);

  const handleSave = async () => {
    if (saving) return;
    if (config.transcription.providerId && !config.transcription.model.trim()) {
      toast.error(t("setting.ai.model-required"));
      return;
    }
    if (config.textGeneration && !config.textGeneration.model.trim()) {
      toast.error(t("setting.ai.model-required"));
      return;
    }
    setSaving(true);
    try {
      const value: Record<string, any> = {
        providers: config.providers.map((provider) => ({
          id: provider.id,
          title: provider.title.trim(),
          type: provider.type,
          endpoint: provider.endpoint.trim(),
          apiKey: provider.apiKey,
        })),
        transcription: config.transcription.providerId
          ? {
              providerId: config.transcription.providerId,
              model: config.transcription.model.trim(),
              language: config.transcription.language.trim(),
              prompt: config.transcription.prompt,
            }
          : null,
      };
      value.textGeneration = config.textGeneration;

      await updateSetting({
        name: "instance/settings/AI",
        value: { case: "aiSetting", value },
      } as any);
      await queryClient.invalidateQueries({ queryKey: aiKeys.all });
      savedConfig.current = config;
      toast.success(t("message.update-succeed"));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to save AI settings");
    } finally {
      setSaving(false);
    }
  };

  const handleProviderSave = () => {
    if (!draft) return;
    const title = draft.title.trim();
    if (!title) {
      setProviderError(t("setting.ai.provider-title-required"));
      return;
    }
    const spec = findSpec(providerTypes, draft.type);
    if (!spec) {
      setProviderError(t("setting.ai.provider-type-required"));
      return;
    }
    if (!spec.defaultEndpoint && !draft.endpoint.trim()) {
      setProviderError(t("setting.ai.endpoint-required"));
      return;
    }
    if (spec.local && !draft.endpoint.trim()) {
      setProviderError(t("setting.ai.worker-endpoint-required"));
      return;
    }
    const existing = config.providers.find((provider) => provider.id === draft.id);
    const sameConnection = Boolean(
      existing &&
      existing.type === draft.type &&
      resolvedEndpoint(existing, providerTypes) === resolvedEndpoint(draft, providerTypes),
    );
    if (draft.apiKeySet && !sameConnection && !draft.apiKey.trim()) {
      setProviderError(t("setting.ai.key-reentry"));
      return;
    }
    if (spec.apiKeyRequired && !draft.apiKey.trim() && !(sameConnection && existing?.apiKeySet)) {
      setProviderError(t("setting.ai.api-key-required"));
      return;
    }

    const normalized: LocalAIProvider = { ...draft, title, endpoint: draft.endpoint.trim() };
    setConfig((prev) => ({
      ...prev,
      providers: existing
        ? prev.providers.map((provider) => provider.id === normalized.id ? normalized : provider)
        : [...prev.providers, normalized],
      transcription: prev.transcription.providerId === normalized.id
        ? !supports(normalized, "TRANSCRIPTION", providerTypes)
          ? { providerId: "", model: "", language: "", prompt: "" }
          : existing && existing.type !== normalized.type
            ? { ...prev.transcription, model: suggestedModel(spec, "TRANSCRIPTION") }
            : prev.transcription
        : prev.transcription,
      textGeneration: prev.textGeneration?.providerId === normalized.id
        ? !supports(normalized, "TEXT_GENERATION", providerTypes)
          ? null
          : existing && existing.type !== normalized.type
            ? { ...prev.textGeneration, model: suggestedModel(spec, "TEXT_GENERATION") }
            : prev.textGeneration
        : prev.textGeneration,
    }));
    void queryClient.invalidateQueries({ queryKey: aiKeys.providerModels(normalized.id) });
    setEditingProvider(undefined);
  };

  const handleDeleteProvider = () => {
    if (!deleteTarget) return;
    setConfig((prev) => ({
      providers: prev.providers.filter((provider) => provider.id !== deleteTarget.id),
      transcription: prev.transcription.providerId === deleteTarget.id
        ? { providerId: "", model: "", language: "", prompt: "" }
        : prev.transcription,
      textGeneration: prev.textGeneration?.providerId === deleteTarget.id ? null : prev.textGeneration,
    }));
    setDeleteTarget(undefined);
  };

  const changeProviderType = (type: number) => {
    if (!draft) return;
    const previousLabel = providerTypeLabel(draft.type, t);
    const followsType = !draft.title.trim() || draft.title === previousLabel;
    setDraft({
      ...draft,
      type,
      title: followsType ? providerTypeLabel(type, t) : draft.title,
      endpoint: "",
      apiKey: "",
    });
    setProviderError("");
  };

  return (
    <SettingSection title={t("setting.ai.label")} description={t("setting.ai.description")}>
      <SettingGroup
        title={t("setting.ai.integrations-title")}
        description={t("setting.ai.integrations-description")}
        actions={
          <Button
            size="sm"
            disabled={loadingSetting || loadingProviderTypes || Boolean(providerTypeError)}
            onClick={() => setEditingProvider(newProvider(providerTypes, t))}
          >
            <PlusIcon className="size-4" />
            {t("setting.ai.add-provider")}
          </Button>
        }
      >
        {providerTypeError && (
          <p className="text-sm text-destructive">{providerTypeError instanceof Error ? providerTypeError.message : "Failed to load provider types"}</p>
        )}
        {config.providers.length === 0 && <p className="text-sm text-muted-foreground">{t("setting.ai.no-providers")}</p>}
        {config.providers.map((provider) => {
          const spec = findSpec(providerTypes, provider.type);
          const builtIn = provider.id === BUILTIN_PROVIDER_ID;
          return (
            <div key={provider.id} className="flex min-w-0 flex-col gap-3 rounded-lg border border-border/70 p-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium">{provider.title}</span>
                  <span className="rounded bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                    {builtIn ? t("setting.ai.builtin") : providerTypeLabel(provider.type, t)}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {builtIn || !spec?.apiKeyRequired || provider.apiKeySet ? t("setting.ai.configured") : t("setting.ai.not-configured")}
                  </span>
                </div>
                {!builtIn && (
                  <p className="mt-1 truncate font-mono text-xs text-muted-foreground">
                    {provider.endpoint || spec?.defaultEndpoint || t("setting.ai.default-endpoint")}
                  </p>
                )}
                {provider.apiKeyHint && <p className="mt-1 text-xs text-muted-foreground">{t("setting.ai.current-key", { key: provider.apiKeyHint })}</p>}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Button size="sm" variant="outline" disabled={builtIn} onClick={() => setEditingProvider(provider)}>
                  <PencilIcon className="size-3.5" />
                  {t("common.edit")}
                </Button>
                <Button size="sm" variant="ghost" disabled={builtIn} onClick={() => setDeleteTarget(provider)}>
                  <Trash2Icon className="size-3.5" />
                  {t("common.delete")}
                </Button>
              </div>
            </div>
          );
        })}
      </SettingGroup>

      <SettingGroup
        title={t("setting.ai.text-generation-title")}
        description={t("setting.ai.text-generation-description")}
        showSeparator
        actions={savedTextGenerationProvider ? (
          <Button size="sm" variant="outline" onClick={() => setTryingTags(true)}>
            {t("setting.ai.try-tags-title")}
          </Button>
        ) : undefined}
      >
        {textGenerationProviders.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("setting.ai.text-generation-empty-providers")}</p>
        ) : (
          <>
            <SettingRow label={t("setting.ai.text-generation-provider")}>
              <Select
                value={config.textGeneration?.providerId || "none"}
                onValueChange={(value) => {
                  const provider = config.providers.find((item) => item.id === value);
                  const spec = provider ? findSpec(providerTypes, provider.type) : undefined;
                  setConfig((prev) => ({
                    ...prev,
                    textGeneration: value === "none"
                      ? null
                      : { providerId: value, model: suggestedModel(spec, "TEXT_GENERATION") },
                  }));
                }}
              >
                <SelectTrigger className="w-full sm:w-72">
                  <SelectValue placeholder={t("setting.ai.text-generation-no-provider")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{t("setting.ai.text-generation-no-provider")}</SelectItem>
                  {textGenerationProviders.map((provider) => (
                    <SelectItem key={provider.id} value={provider.id}>{provider.title}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </SettingRow>
            {textGenerationProvider && config.textGeneration && (
              <SettingRow label={t("setting.ai.text-generation-model")} description={t("setting.ai.text-generation-model-help")}>
                <div className="w-full sm:w-96">
                  <Input
                    list="ai-text-generation-model-options"
                    value={config.textGeneration.model}
                    onChange={(event) => setConfig((prev) => ({
                      ...prev,
                      textGeneration: prev.textGeneration ? { ...prev.textGeneration, model: event.target.value } : null,
                    }))}
                    placeholder={suggestedModel(findSpec(providerTypes, textGenerationProvider.type), "TEXT_GENERATION")}
                  />
                  <datalist id="ai-text-generation-model-options">
                    {(textGenerationModels.data?.models || []).map((model: string) => <option key={model} value={model} />)}
                  </datalist>
                  {textGenerationModels.isLoading && <p className="mt-1 text-xs text-muted-foreground">{t("common.loading")}</p>}
                  {textGenerationModels.error && <p className="mt-1 text-xs text-destructive">{textGenerationModels.error instanceof Error ? textGenerationModels.error.message : "Failed to list models"}</p>}
                </div>
              </SettingRow>
            )}
          </>
        )}
      </SettingGroup>

      <SettingGroup
        title={t("setting.ai.transcription-title")}
        description={t("setting.ai.transcription-description")}
        showSeparator
        actions={savedTranscriptionProvider ? (
          <Button size="sm" variant="outline" onClick={() => setTryingTranscription(true)}>
            {t("setting.ai.try-transcription-title")}
          </Button>
        ) : undefined}
      >
        {transcriptionProviders.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("setting.ai.transcription-empty-providers")}</p>
        ) : (
          <>
            <SettingRow label={t("setting.ai.transcription-provider")}>
              <Select
                value={config.transcription.providerId || "none"}
                onValueChange={(value) => {
                  const provider = config.providers.find((item) => item.id === value);
                  const spec = provider ? findSpec(providerTypes, provider.type) : undefined;
                  setConfig((prev) => ({
                    ...prev,
                    transcription: {
                      ...prev.transcription,
                      providerId: value === "none" ? "" : value,
                      model: provider?.id === BUILTIN_PROVIDER_ID
                        ? DEFAULT_TRANSCRIPTION_MODEL
                        : suggestedModel(spec, "TRANSCRIPTION") || prev.transcription.model,
                    },
                  }));
                }}
              >
                <SelectTrigger className="w-full sm:w-72">
                  <SelectValue placeholder={t("setting.ai.transcription-no-provider")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{t("setting.ai.transcription-no-provider")}</SelectItem>
                  {transcriptionProviders.map((provider) => (
                    <SelectItem key={provider.id} value={provider.id}>{provider.title}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </SettingRow>

            {transcriptionProvider && (
              <>
                {transcriptionProvider.id !== BUILTIN_PROVIDER_ID &&
                  findSpec(providerTypes, transcriptionProvider.type)?.apiKeyRequired &&
                  !transcriptionProvider.apiKeySet && (
                    <p className="text-xs text-destructive">{t("setting.ai.transcription-warning-no-key")}</p>
                  )}
                <SettingRow label={t("setting.ai.transcription-model")} description={t("setting.ai.transcription-model-help")}>
                  <div className="w-full sm:w-96">
                    <Input
                      list="ai-transcription-model-options"
                      value={config.transcription.model}
                      onChange={(event) => setConfig((prev) => ({ ...prev, transcription: { ...prev.transcription, model: event.target.value } }))}
                      placeholder={suggestedModel(findSpec(providerTypes, transcriptionProvider.type), "TRANSCRIPTION") || DEFAULT_TRANSCRIPTION_MODEL}
                    />
                    <datalist id="ai-transcription-model-options">
                      {(transcriptionModels.data?.models || []).map((model: string) => <option key={model} value={model} />)}
                    </datalist>
                    {transcriptionModels.isLoading && <p className="mt-1 text-xs text-muted-foreground">{t("common.loading")}</p>}
                    {transcriptionModels.error && <p className="mt-1 text-xs text-destructive">{transcriptionModels.error instanceof Error ? transcriptionModels.error.message : "Failed to list models"}</p>}
                  </div>
                </SettingRow>
                <SettingRow label={t("setting.ai.transcription-language")} description={t("setting.ai.transcription-language-help")}>
                  <Input
                    className="w-full sm:w-40"
                    value={config.transcription.language}
                    onChange={(event) => setConfig((prev) => ({ ...prev, transcription: { ...prev.transcription, language: event.target.value } }))}
                    placeholder={t("setting.ai.transcription-language-placeholder")}
                    maxLength={32}
                  />
                </SettingRow>
                <SettingRow label={t("setting.ai.transcription-prompt")} description={t("setting.ai.transcription-prompt-help")} vertical>
                  <Textarea
                    value={config.transcription.prompt}
                    onChange={(event) => setConfig((prev) => ({ ...prev, transcription: { ...prev.transcription, prompt: event.target.value } }))}
                    placeholder={t("setting.ai.transcription-prompt-placeholder")}
                    rows={3}
                    maxLength={4096}
                  />
                </SettingRow>
              </>
            )}
          </>
        )}
      </SettingGroup>

      <div className="flex w-full justify-end">
        <Button disabled={!hasChanges || saving || loadingSetting} onClick={() => void handleSave()}>
          {saving ? t("common.saving") : t("common.save")}
        </Button>
      </div>

      <TagSuggestionsPlayground
        open={tryingTags}
        onOpenChange={setTryingTags}
        source={savedTextGenerationProvider ? savedTextGenerationProvider.title + " · " + (savedTextGeneration?.model || "") : ""}
        unsaved={textGenerationUnsaved}
      />
      <TranscriptionPlayground
        open={tryingTranscription}
        onOpenChange={setTryingTranscription}
        source={savedTranscriptionProvider ? savedTranscriptionProvider.title + " · " + (savedTranscription.model || "") : ""}
        unsaved={transcriptionUnsaved}
      />

      <Dialog open={Boolean(editingProvider)} onOpenChange={(open) => !open && setEditingProvider(undefined)}>
        <DialogContent size="lg">
          <DialogHeader>
            <DialogTitle>{isEditingProvider ? t("setting.ai.edit-provider") : t("setting.ai.add-provider")}</DialogTitle>
            <DialogDescription>{t("setting.ai.dialog-description")}</DialogDescription>
          </DialogHeader>
          {draft && (
            <form className="flex flex-col gap-4" onSubmit={(event) => { event.preventDefault(); handleProviderSave(); }}>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-2">
                  <Label>{t("setting.ai.provider-type")}</Label>
                  <Select value={String(draft.type)} onValueChange={(value) => changeProviderType(Number(value))}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {providerTypes.map((item: any) => (
                        <SelectItem key={item.type} value={String(item.type)}>{providerTypeLabel(Number(item.type), t)}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex flex-col gap-2">
                  <Label>{t("setting.ai.provider-title")}</Label>
                  <Input value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} maxLength={128} />
                </div>
                <div className="flex flex-col gap-2 sm:col-span-2">
                  <Label>{t("setting.ai.endpoint")}</Label>
                  <Input
                    value={draft.endpoint}
                    onChange={(event) => setDraft({ ...draft, endpoint: event.target.value })}
                    placeholder={findSpec(providerTypes, draft.type)?.defaultEndpoint || "https://"}
                    type="url"
                    autoComplete="off"
                    spellCheck={false}
                  />
                  <p className="text-xs text-muted-foreground">{t("setting.ai.endpoint-hint")}</p>
                  {findSpec(providerTypes, draft.type)?.local && (
                    <p className="text-xs text-muted-foreground">{t("setting.ai.worker-endpoint-hint")}</p>
                  )}
                </div>
                <div className="flex flex-col gap-2 sm:col-span-2">
                  <div className="flex items-center justify-between gap-2">
                    <Label>{t("setting.ai.api-key")}</Label>
                    {findSpec(providerTypes, draft.type)?.apiKeyUrl && (
                      <a className="text-xs text-primary underline" href={findSpec(providerTypes, draft.type).apiKeyUrl} target="_blank" rel="noreferrer">
                        {t("setting.ai.get-api-key")}
                      </a>
                    )}
                  </div>
                  <div className="relative">
                    <Input
                      type={keyVisible ? "text" : "password"}
                      value={draft.apiKey}
                      onChange={(event) => setDraft({ ...draft, apiKey: event.target.value })}
                      placeholder={canReuseDraftKey ? t("setting.ai.keep-api-key") : ""}
                      autoComplete="off"
                      spellCheck={false}
                      autoCapitalize="off"
                    />
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="absolute right-1 top-0.5"
                      aria-label={keyVisible ? t("setting.ai.hide-api-key") : t("setting.ai.show-api-key")}
                      onClick={() => setKeyVisible((value) => !value)}
                    >
                      {keyVisible ? <EyeOffIcon className="size-4" /> : <EyeIcon className="size-4" />}
                    </Button>
                  </div>
                  {canReuseDraftKey && <p className="text-xs text-muted-foreground">{t("setting.ai.current-key", { key: draft.apiKeyHint || t("setting.ai.configured") })}</p>}
                </div>
              </div>
              {providerError && <p className="text-sm text-destructive">{providerError}</p>}
              <DialogFooter>
                <Button type="button" variant="ghost" onClick={() => setEditingProvider(undefined)}>{t("common.cancel")}</Button>
                <Button type="submit">{t("common.save")}</Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(undefined)}
        title={deleteTarget ? t("setting.ai.delete-provider", { title: deleteTarget.title }) : ""}
        description={t("setting.ai.delete-provider-description")}
        confirmLabel={t("common.delete")}
        cancelLabel={t("common.cancel")}
        onConfirm={handleDeleteProvider}
        confirmVariant="destructive"
      />
    </SettingSection>
  );
};

export default AISection;
