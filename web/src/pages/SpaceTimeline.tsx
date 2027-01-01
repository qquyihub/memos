import { SettingsIcon } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import Empty from "@/components/Empty";
import MemoView from "@/components/MemoView/MemoView";
import PagedMemoList from "@/components/PagedMemoList";
import SpaceIcon from "@/components/SpaceIcon";
import { Button } from "@/components/ui/button";
import useCurrentUser from "@/hooks/useCurrentUser";
import { useSpace } from "@/hooks/useSpaceQueries";
import { useTranslate } from "@/utils/i18n";

const SpaceTimeline = () => {
  const t = useTranslate();
  const currentUser = useCurrentUser();
  const { spaceUid = "" } = useParams<{ spaceUid: string }>();
  const spaceName = `spaces/${spaceUid}`;
  const { data: space, isLoading } = useSpace(currentUser?.name, spaceName);

  if (isLoading) {
    return <div className="p-6 text-sm text-muted-foreground">{t("common.loading")}</div>;
  }

  if (!space) {
    return (
      <div className="flex w-full flex-col items-center py-20">
        <Empty />
        <p className="mt-3 text-sm text-muted-foreground">{t("space.not-found")}</p>
        <Link className="mt-3 text-sm text-primary hover:underline" to="/spaces">
          {t("space.back")}
        </Link>
      </div>
    );
  }

  return (
    <section className="@container w-full min-h-full flex flex-col items-center pb-8">
      <div className="w-full max-w-3xl px-4 sm:px-6 mb-5 flex items-center gap-3">
        <SpaceIcon icon={space.icon} className="size-11 shrink-0 text-2xl" />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-xl font-semibold">{space.title}</h1>
          {space.description && <p className="mt-1 text-sm text-muted-foreground">{space.description}</p>}
          {typeof space.memberCount === "number" && (
            <p className="mt-1 text-xs text-muted-foreground">
              {t("space.member-count", { count: space.memberCount })}
            </p>
          )}
        </div>
        <Link
          to={`/spaces/${spaceUid}/settings`}
          className="inline-flex h-9 items-center gap-2 rounded-md border border-input bg-background px-3 text-sm font-medium shadow-sm transition-colors hover:bg-accent hover:text-accent-foreground"
        >
          <SettingsIcon className="size-4" />
          {t("common.settings")}
        </Link>
      </div>

      <div className="w-full max-w-3xl px-4 sm:px-6">
        <PagedMemoList
          renderer={(memo) => (
            <MemoView
              key={`${memo.name}-${memo.updateTime}`}
              memo={memo}
              showCreator
              showVisibility
              compact
              showSpace
            />
          )}
          orderBy="create_time desc"
          filter={`space == ${JSON.stringify(spaceName)}`}
          showCreator
          showMemoEditor
          defaultSpace={spaceName}
          editorCacheKey={`space-memo-editor-${spaceUid}`}
        />
      </div>
    </section>
  );
};

export default SpaceTimeline;
