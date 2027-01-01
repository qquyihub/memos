import { timestampDate } from "@bufbuild/protobuf/wkt";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { useEffect, useMemo } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import MemoView from "@/components/MemoView/MemoView";
import MobileHeader from "@/components/MobileHeader";
import PagedMemoList from "@/components/PagedMemoList";
import { Button } from "@/components/ui/button";
import useMediaQuery from "@/hooks/useMediaQuery";
import { useInfiniteMemos } from "@/hooks/useMemoQueries";
import { usePlace } from "@/contexts/PlaceContext";
import useCurrentUser from "@/hooks/useCurrentUser";
import { buildMemoCreatorFilter } from "@/helpers/resource-names";
import { cn } from "@/lib/utils";
import { State } from "@/types/proto/api/v1/common_pb";
import type { Memo } from "@/types/proto/api/v1/memo_service_pb";
import { useTranslate } from "@/utils/i18n";
import { getCalendarDayPreview, getLocalCalendarDayRange } from "./calendar-utils";

function getMonthRange(year: number, month: number) {
  const start = new Date(year, month, 1);
  const end = new Date(year, month + 1, 1);
  return {
    start,
    end,
    startSeconds: start.getTime() / 1000,
    endSeconds: end.getTime() / 1000,
  };
}

function buildMonthPath(year: number, month: number) {
  return `/calendar/${year}/${month + 1}`;
}

const Calendar = () => {
  const t = useTranslate();
  const md = useMediaQuery("md");
  const navigate = useNavigate();
  const params = useParams<{ year?: string; month?: string; day?: string }>();
  const { place } = usePlace();
  const currentUser = useCurrentUser();
  const now = new Date();

  const parsedYear = Number(params.year);
  const parsedMonth = Number(params.month);
  const year = Number.isInteger(parsedYear) && parsedYear > 0 ? parsedYear : now.getFullYear();
  const month = Number.isInteger(parsedMonth) && parsedMonth >= 1 && parsedMonth <= 12 ? parsedMonth - 1 : now.getMonth();
  const selectedDay = params.day ? Number(params.day) : undefined;
  const { start, startSeconds, endSeconds } = getMonthRange(year, month);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const selectedDate = selectedDay && Number.isInteger(selectedDay) && selectedDay >= 1 && selectedDay <= daysInMonth
    ? new Date(year, month, selectedDay)
    : undefined;

  const dateFilter = `created_ts >= ${startSeconds} && created_ts < ${endSeconds}`;
  const placeFilter = place.type === "space"
    ? `space == ${JSON.stringify(place.spaceName)}`
    : place.type === "home" && currentUser
      ? buildMemoCreatorFilter(currentUser.name)
      : undefined;
  const filter = [dateFilter, placeFilter].filter(Boolean).join(" && ");

  const {
    data,
    isLoading,
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
    fetchNextPage,
  } = useInfiniteMemos({
    state: State.NORMAL,
    filter,
    pageSize: 500,
    orderBy: "create_time asc",
  });

  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage && !isFetchNextPageError) {
      void fetchNextPage();
    }
  }, [fetchNextPage, hasNextPage, isFetchNextPageError, isFetchingNextPage]);

  const memos = useMemo(() => data?.pages.flatMap((page) => page.memos) ?? [], [data?.pages]);
  const memosByDay = useMemo(() => {
    const map = new Map<number, Memo[]>();
    for (const memo of memos) {
      if (!memo.createTime) continue;
      const day = timestampDate(memo.createTime).getDate();
      const list = map.get(day) || [];
      list.push(memo);
      map.set(day, list);
    }
    return map;
  }, [memos]);

  const firstWeekday = start.getDay();
  const cells = Array.from({ length: 42 }, (_, index) => {
    const date = new Date(year, month, 1 + index - firstWeekday);
    return { date, day: date.getDate(), inMonth: date.getMonth() === month };
  });
  const prevMonth = new Date(year, month - 1, 1);
  const nextMonth = new Date(year, month + 1, 1);
  const selectedDayRange = selectedDate ? getLocalCalendarDayRange(selectedDate) : { startSeconds: 0, endSeconds: 0 };
  const selectedDayStart = selectedDayRange.startSeconds;
  const selectedDayEnd = selectedDayRange.endSeconds;
  const monthValue = `${year}-${String(month + 1).padStart(2, "0")}`;
  const weekdayLabels = Array.from({ length: 7 }, (_, index) =>
    new Date(2024, 0, 7 + index).toLocaleDateString(undefined, { weekday: "short" }),
  );

  return (
    <section className="@container flex min-h-full w-full flex-col items-center justify-start pb-8 sm:pt-3 md:pt-6">
      {!md && <MobileHeader />}
      <div className={cn("w-full px-4 sm:px-6", selectedDate ? "max-w-6xl" : "max-w-5xl")}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold">{t("calendar.calendar")}</h1>
            <p className="text-sm text-muted-foreground">
              {start.toLocaleDateString(undefined, { year: "numeric", month: "long" })}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <Button variant="ghost" size="icon" aria-label={t("calendar.previous-month")} asChild>
              <Link to={buildMonthPath(prevMonth.getFullYear(), prevMonth.getMonth())}>
                <ChevronLeftIcon />
              </Link>
            </Button>
            <input
              type="month"
              aria-label={t("calendar.select-month")}
              value={monthValue}
              onChange={(event) => {
                const [nextYear, nextMonth] = event.target.value.split("-").map(Number);
                if (nextYear > 0 && nextMonth >= 1 && nextMonth <= 12) {
                  navigate(buildMonthPath(nextYear, nextMonth - 1));
                }
              }}
              className="h-9 min-w-36 rounded-md border border-input bg-background px-2 text-sm"
            />
            <Button variant="outline" size="sm" asChild>
              <Link to={buildMonthPath(now.getFullYear(), now.getMonth())}>{t("calendar.today")}</Link>
            </Button>
            <Button variant="ghost" size="icon" aria-label={t("calendar.next-month")} asChild>
              <Link to={buildMonthPath(nextMonth.getFullYear(), nextMonth.getMonth())}>
                <ChevronRightIcon />
              </Link>
            </Button>
          </div>
        </div>

        <div className={cn("grid items-start gap-4", selectedDate && "lg:grid-cols-[minmax(0,1fr)_minmax(20rem,0.85fr)]")}>
          <div className="min-w-0">
            <div className="overflow-hidden rounded-xl border border-border bg-card">
              <div className="grid grid-cols-7 border-b border-border bg-muted/30">
                {weekdayLabels.map((label, index) => (
                  <div key={index} className="px-1 py-2 text-center text-xs font-medium text-muted-foreground sm:px-2">
                    {label}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7">
                {cells.map((cell) => {
                  const dayMemos = cell.inMonth ? memosByDay.get(cell.day) || [] : [];
                  const dayPreview = getCalendarDayPreview(dayMemos, md ? 3 : 2);
                  const isToday = cell.date.toDateString() === now.toDateString();
                  const isSelected = Boolean(selectedDate && cell.date.toDateString() === selectedDate.toDateString());
                  const label = cell.date.toLocaleDateString(undefined, { dateStyle: "full" });
                  return (
                    <button
                      type="button"
                      key={cell.date.toISOString()}
                      aria-label={label + (dayMemos.length ? `, ${dayMemos.length} memos` : "")}
                      aria-pressed={isSelected}
                      onClick={() => navigate(`${buildMonthPath(cell.date.getFullYear(), cell.date.getMonth())}/${cell.day}`)}
                      className={cn(
                        "relative flex h-24 min-h-24 min-w-0 flex-col items-start gap-1 overflow-hidden border-b border-r border-border p-1.5 text-left align-top transition-colors last:border-r-0 sm:h-28 sm:min-h-28 sm:p-2",
                        cell.inMonth ? "hover:bg-accent/40" : "bg-muted/10 text-muted-foreground/60 hover:bg-muted/30",
                        isSelected && "bg-accent/60",
                      )}
                    >
                      <span
                        className={cn(
                          "flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-medium",
                          isToday && "bg-primary text-primary-foreground",
                          !isToday && cell.inMonth && "text-foreground",
                        )}
                      >
                        {cell.day}
                      </span>
                      {cell.inMonth && (
                        <div className="flex w-full min-w-0 flex-col gap-0.5">
                          {dayPreview.items.map((memo) => (
                            <span key={memo.name} className="truncate rounded bg-primary/10 px-1 py-0.5 text-[10px] leading-4 text-foreground">
                              {memo.snippet || memo.content || "·"}
                            </span>
                          ))}
                          {dayPreview.moreCount > 0 && (
                            <span className="truncate text-[10px] leading-4 text-muted-foreground">
                              {t("calendar.more-memos", { count: dayPreview.moreCount })}
                            </span>
                          )}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
            {(isLoading || isFetchingNextPage) && (
              <p className="mt-3 text-center text-xs text-muted-foreground">{t("common.loading")}</p>
            )}
            {isFetchNextPageError && (
              <div className="mt-3 flex items-center justify-center gap-2 text-xs text-destructive">
                <span>{t("calendar.load-more-error")}</span>
                <Button size="sm" variant="outline" onClick={() => void fetchNextPage()}>{t("common.retry")}</Button>
              </div>
            )}
          </div>

          {selectedDate ? (
            <aside className="min-w-0 rounded-xl border border-border bg-card p-3 sm:p-4">
              <div className="mb-2 flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">
                  {selectedDate.toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" })}
                </h2>
                <Button variant="ghost" size="sm" onClick={() => navigate(buildMonthPath(year, month))}>
                  {t("calendar.all-memos")}
                </Button>
              </div>
              <PagedMemoList
                renderer={(memo) => (
                  <MemoView key={`${memo.name}-${memo.updateTime}`} memo={memo} showVisibility showPinned compact showSpace />
                )}
                orderBy="create_time desc"
                filter={[`created_ts >= ${selectedDayStart} && created_ts < ${selectedDayEnd}`, placeFilter].filter(Boolean).join(" && ")}
                showMemoEditor
                defaultCreateTime={selectedDate}
              />
            </aside>
          ) : (
            <div className="mt-5 min-w-0 lg:col-span-full">
              <PagedMemoList
                renderer={(memo) => (
                  <MemoView key={`${memo.name}-${memo.updateTime}`} memo={memo} showVisibility showPinned compact showSpace />
                )}
                orderBy="create_time desc"
                filter={filter}
              />
            </div>
          )}
        </div>
      </div>
    </section>
  );
};

export default Calendar;
