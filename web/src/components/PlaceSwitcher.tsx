import { useState } from "react";
import { CheckIcon, ChevronDownIcon, EarthIcon, LibraryIcon, PlusIcon, UsersIcon } from "lucide-react";
import { matchPath, useLocation, useNavigate } from "react-router-dom";
import CreateSpaceDialog from "@/components/CreateSpaceDialog";
import SpaceIcon from "@/components/SpaceIcon";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import useCurrentUser from "@/hooks/useCurrentUser";
import { useSpaces } from "@/hooks/useSpaceQueries";
import { Routes } from "@/router";
import type { Space } from "@/types/space";
import { useTranslate } from "@/utils/i18n";

interface Props {
  collapsed?: boolean;
}

export function getActiveSpaceUid(pathname: string): string | undefined {
  return matchPath("/spaces/:spaceUid", pathname)?.params.spaceUid;
}

const getSpaceUid = (space: Space) => space.name.split("/").pop() || "";

const PlaceSwitcher = ({ collapsed = false }: Props) => {
  const t = useTranslate();
  const currentUser = useCurrentUser();
  const location = useLocation();
  const navigate = useNavigate();
  const { data: spaces = [], isLoading } = useSpaces(currentUser?.name, { enabled: Boolean(currentUser) });
  const [createOpen, setCreateOpen] = useState(false);

  const activeSpaceUid = getActiveSpaceUid(location.pathname);
  const activeSpace = spaces.find((space) => getSpaceUid(space) === activeSpaceUid);
  const activeTitle = activeSpace?.title
    ?? (activeSpaceUid
      ? t("space.spaces")
      : location.pathname === Routes.EXPLORE
        ? t("common.explore")
        : location.pathname === Routes.SPACES
          ? t("space.spaces")
          : t("common.memos"));

  const handleSpaceCreated = (space: Space) => {
    const uid = getSpaceUid(space);
    if (uid) navigate(`${Routes.SPACES}/${uid}`);
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className={`mb-3 flex min-h-10 w-full items-center gap-2 rounded-xl px-2 py-2 text-left text-sm font-semibold text-sidebar-foreground transition-colors hover:bg-sidebar-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${collapsed ? "justify-center" : "justify-between"}`}
            aria-label={activeTitle}
            title={collapsed ? activeTitle : undefined}
          >
            <span className="flex min-w-0 items-center gap-2">
              {activeSpace ? (
                <SpaceIcon icon={activeSpace.icon} className="size-7 text-base" />
              ) : activeTitle === t("common.explore") ? (
                <EarthIcon className="size-6 shrink-0" />
              ) : activeTitle === t("space.spaces") ? (
                <UsersIcon className="size-6 shrink-0" />
              ) : (
                <LibraryIcon className="size-6 shrink-0" />
              )}
              {!collapsed && <span className="truncate">{activeTitle}</span>}
            </span>
            {!collapsed && <ChevronDownIcon className="size-4 shrink-0 text-muted-foreground" />}
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align={collapsed ? "center" : "start"}
          side={collapsed ? "right" : "bottom"}
          sideOffset={8}
          className="max-h-[75vh] w-64 overflow-y-auto"
        >
          {currentUser && (
            <DropdownMenuItem onSelect={() => navigate(Routes.HOME)} className={location.pathname === Routes.HOME ? "bg-accent" : ""}>
              <LibraryIcon className="size-4" />
              {t("common.memos")}
              {location.pathname === Routes.HOME && <CheckIcon className="ml-auto size-4" />}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={() => navigate(Routes.EXPLORE)} className={location.pathname === Routes.EXPLORE ? "bg-accent" : ""}>
            <EarthIcon className="size-4" />
            {t("common.explore")}
            {location.pathname === Routes.EXPLORE && <CheckIcon className="ml-auto size-4" />}
          </DropdownMenuItem>

          {currentUser && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="flex items-center justify-between">
                {t("space.spaces")}
                <button
                  type="button"
                  className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
                  aria-label={t("space.create")}
                  title={t("space.create")}
                  onClick={(event) => {
                    event.preventDefault();
                    setCreateOpen(true);
                  }}
                >
                  <PlusIcon className="size-4" />
                </button>
              </DropdownMenuLabel>
              {isLoading ? (
                <DropdownMenuItem disabled>{t("common.loading")}</DropdownMenuItem>
              ) : spaces.length > 0 ? (
                spaces.map((space) => {
                  const uid = getSpaceUid(space);
                  const selected = uid === activeSpaceUid;
                  return (
                    <DropdownMenuItem
                      key={space.name}
                      onSelect={() => navigate(`${Routes.SPACES}/${uid}`)}
                      className={selected ? "bg-accent" : ""}
                    >
                      <SpaceIcon icon={space.icon} className="size-5 text-xs" />
                      <span className="min-w-0 flex-1 truncate">{space.title}</span>
                      {selected && <CheckIcon className="size-4 shrink-0" />}
                    </DropdownMenuItem>
                  );
                })
              ) : (
                <DropdownMenuItem disabled>{t("space.empty")}</DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => navigate(Routes.SPACES)}>
                <UsersIcon className="size-4" />
                {t("space.spaces")}
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {currentUser && (
        <CreateSpaceDialog open={createOpen} onOpenChange={setCreateOpen} onCreated={handleSpaceCreated} />
      )}
    </>
  );
};

export default PlaceSwitcher;
