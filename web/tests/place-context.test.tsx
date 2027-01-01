import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { PlaceProvider, usePlace } from "@/contexts/PlaceContext";

const createWrapper = (path: string) => {
  return ({ children }: { children: ReactNode }) => (
    <MemoryRouter initialEntries={[path]}>
      <PlaceProvider>{children}</PlaceProvider>
    </MemoryRouter>
  );
};

afterEach(() => localStorage.clear());

describe("global place context", () => {
  it("restores a selected Space when opening a global view directly", () => {
    localStorage.setItem("memos-selected-place", JSON.stringify({ type: "space", spaceName: "spaces/team" }));
    const { result } = renderHook(() => usePlace(), { wrapper: createWrapper("/calendar") });
    expect(result.current.place).toEqual({ type: "space", spaceName: "spaces/team" });
  });

  it("updates the persisted place when the user changes selection", () => {
    const { result } = renderHook(() => usePlace(), { wrapper: createWrapper("/calendar") });
    act(() => result.current.setPlace({ type: "space", spaceName: "spaces/team" }));
    expect(result.current.place).toEqual({ type: "space", spaceName: "spaces/team" });
    expect(localStorage.getItem("memos-selected-place")).toBe(JSON.stringify({ type: "space", spaceName: "spaces/team" }));
  });

  it("derives the selected Space from a direct Space route", async () => {
    const { result } = renderHook(() => usePlace(), { wrapper: createWrapper("/spaces/team/settings") });
    await waitFor(() => {
      expect(result.current.place).toEqual({ type: "space", spaceName: "spaces/team" });
    });
  });

  it("resets the place when navigating to Home or Explore entry routes", async () => {
    localStorage.setItem("memos-selected-place", JSON.stringify({ type: "space", spaceName: "spaces/team" }));
    const { result: home } = renderHook(() => usePlace(), { wrapper: createWrapper("/home") });
    await waitFor(() => expect(home.current.place).toEqual({ type: "home" }));

    localStorage.setItem("memos-selected-place", JSON.stringify({ type: "space", spaceName: "spaces/team" }));
    const { result: explore } = renderHook(() => usePlace(), { wrapper: createWrapper("/explore") });
    await waitFor(() => expect(explore.current.place).toEqual({ type: "explore" }));
  });
});
