import { describe, expect, it } from "vitest";
import { getActiveSpaceUid } from "@/components/PlaceSwitcher";

describe("place switcher route selection", () => {
  it("recognizes a Space timeline route", () => {
    expect(getActiveSpaceUid("/spaces/space-123")).toBe("space-123");
  });

  it("does not treat the Space directory as a selected Space", () => {
    expect(getActiveSpaceUid("/spaces")).toBeUndefined();
  });

  it("does not treat nested management routes as the timeline route", () => {
    expect(getActiveSpaceUid("/spaces/space-123/settings")).toBeUndefined();
  });

  it("does not select a Space on global pages", () => {
    expect(getActiveSpaceUid("/home")).toBeUndefined();
    expect(getActiveSpaceUid("/explore")).toBeUndefined();
  });
});
