// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { setPwaState, useCatalogIsLive } from "./store";

const setOnline = (v: boolean) => {
  Object.defineProperty(navigator, "onLine", { configurable: true, get: () => v });
  window.dispatchEvent(new Event(v ? "online" : "offline"));
};

afterEach(() => { act(() => { setPwaState({ savedData: false }); setOnline(true); }); });

// F5: stock levels are only presented as current while the catalog on screen comes from the API right now.
describe("useCatalogIsLive", () => {
  it("is live online with an answer from the network", () => {
    setOnline(true);
    expect(renderHook(() => useCatalogIsLive()).result.current).toBe(true);
  });
  it("is not live offline (saved catalog data is never authoritative)", () => {
    const { result } = renderHook(() => useCatalogIsLive());
    act(() => setOnline(false));
    expect(result.current).toBe(false);
  });
  it("is not live when the worker answered from its saved copy, even though the device reports a network", () => {
    const { result } = renderHook(() => useCatalogIsLive());
    act(() => setPwaState({ savedData: true }));
    expect(result.current).toBe(false);
    act(() => setPwaState({ savedData: false }));
    expect(result.current).toBe(true);
  });
});
