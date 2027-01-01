import { describe, expect, it } from "vitest";
import { getCalendarDayPreview } from "@/pages/calendar-utils";

describe("calendar day preview", () => {
  it("shows every memo when the day fits", () => {
    const memos = ["one", "two"];
    expect(getCalendarDayPreview(memos, 3)).toEqual({ items: memos, moreCount: 0 });
  });

  it("keeps visible rows and counts every remaining memo", () => {
    const memos = ["one", "two", "three", "four", "five"];
    expect(getCalendarDayPreview(memos, 3)).toEqual({ items: ["one", "two", "three"], moreCount: 2 });
  });

  it("handles empty and zero-row cells without negative counts", () => {
    expect(getCalendarDayPreview(["one"], 0)).toEqual({ items: [], moreCount: 1 });
    expect(getCalendarDayPreview([], 3)).toEqual({ items: [], moreCount: 0 });
  });
});
