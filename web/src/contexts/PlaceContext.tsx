import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { matchPath, useLocation } from "react-router-dom";

export type PlaceSelection =
  | { type: "home" }
  | { type: "explore" }
  | { type: "space"; spaceName: string };

interface PlaceContextValue {
  place: PlaceSelection;
  setPlace: (place: PlaceSelection) => void;
}

const STORAGE_KEY = "memos-selected-place";
const PlaceContext = createContext<PlaceContextValue | null>(null);

function readStoredPlace(): PlaceSelection {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { type: "home" };
    const value = JSON.parse(raw) as Partial<PlaceSelection>;
    if (value.type === "explore") return { type: "explore" };
    if (value.type === "space" && typeof value.spaceName === "string" && /^spaces\/[A-Za-z0-9_-]+$/.test(value.spaceName)) {
      return { type: "space", spaceName: value.spaceName };
    }
  } catch {
    // Ignore unavailable or malformed browser storage and use Home.
  }
  return { type: "home" };
}

export function PlaceProvider({ children }: { children: ReactNode }) {
  const location = useLocation();
  const [place, setPlaceState] = useState<PlaceSelection>(readStoredPlace);

  const setPlace = useCallback((nextPlace: PlaceSelection) => {
    setPlaceState(nextPlace);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(nextPlace));
    } catch {
      // The in-memory selection still works when storage is unavailable.
    }
  }, []);

  useEffect(() => {
    const spaceUid = matchPath({ path: "/spaces/:spaceUid", end: false }, location.pathname)?.params.spaceUid;
    if (spaceUid && /^[A-Za-z0-9_-]+$/.test(spaceUid)) {
      setPlace({ type: "space", spaceName: `spaces/${spaceUid}` });
    } else if (location.pathname === "/home") {
      setPlace({ type: "home" });
    } else if (location.pathname === "/explore") {
      setPlace({ type: "explore" });
    }
  }, [location.pathname, setPlace]);

  const value = useMemo(() => ({ place, setPlace }), [place, setPlace]);

  return <PlaceContext.Provider value={value}>{children}</PlaceContext.Provider>;
}

export function usePlace() {
  const context = useContext(PlaceContext);
  if (!context) throw new Error("usePlace must be used within PlaceProvider");
  return context;
}
