export interface CalendarDayPreview<T> {
  items: T[];
  moreCount: number;
}

/** Keep a calendar day cell within its visible rows and count every hidden memo. */
export function getCalendarDayPreview<T>(memos: T[], visibleLimit: number): CalendarDayPreview<T> {
  const limit = Math.max(0, Math.floor(visibleLimit));
  return {
    items: memos.slice(0, limit),
    moreCount: Math.max(0, memos.length - limit),
  };
}

/** Return local calendar-day boundaries, respecting daylight-saving transitions. */
export function getLocalCalendarDayRange(date: Date) {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const end = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
  return {
    startSeconds: start.getTime() / 1000,
    endSeconds: end.getTime() / 1000,
  };
}
