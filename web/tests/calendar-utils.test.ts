import { describe, expect, it } from "vitest";
import { getCalendarDayPreview, getLocalCalendarDayRange } from "@/pages/calendar-utils";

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

describe("local calendar day range", () => {
  it("ends at the start of the next local day rather than adding a fixed 24 hours", () => {
    const date = new Date(2027, 0, 1, 12, 30);
    const range = getLocalCalendarDayRange(date);
    expect(new Date(range.startSeconds * 1000).getDate()).toBe(1);
    expect(new Date(range.endSeconds * 1000).getDate()).toBe(2);
  });
});
