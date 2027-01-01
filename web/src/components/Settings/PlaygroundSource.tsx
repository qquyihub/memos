import { useTranslate } from "@/utils/i18n";

const PlaygroundSource = ({ source, unsaved }: { source: string; unsaved: boolean }) => {
  const t = useTranslate();
  return (
    <p className="min-w-0 text-xs text-muted-foreground">
      <span className="break-all">{source || t("setting.ai.playground-no-provider")}</span>
      {unsaved && <span className="block">{t("setting.ai.try-uses-saved")}</span>}
    </p>
  );
};

export default PlaygroundSource;
