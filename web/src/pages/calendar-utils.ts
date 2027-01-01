export interface CalendarDayPreview<T> {
  items: T[];
  moreCount: number;
}

/** Keep the month cell within its available rows while reporting every remaining memo. */
export function getCalendarDayPreview<T>(memos: T[], visibleLimit: number): CalendarDayPreview<T> {
  const limit = Math.max(0, Math.floor(visibleLimit));
  return {
    items: memos.slice(0, limit),
    moreCount: Math.max(0, memos.length - limit),
  };
}
