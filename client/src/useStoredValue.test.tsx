// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useStoredValue } from "./useStoredValue";
import { createStore, type StorageDeclaration } from "./storage";
import { cleanup } from "@testing-library/react";

afterEach(cleanup);

const declaration: StorageDeclaration<string> = {
  key: "test.hook",
  entry: { version: 1, fallback: "fallback" },
};

describe("useStoredValue", () => {
  it("seeds state from the store and writes through on update", () => {
    localStorage.setItem("test.hook", '{"v":1,"value":"stored"}');

    const { result } = renderHook(() => useStoredValue(declaration));

    expect(result.current[0]).toBe("stored");

    act(() => result.current[1]("next"));

    expect(result.current[0]).toBe("next");
    // Write-through: a fresh store over the same key sees it.
    expect(createStore(declaration).read()).toBe("next");

    localStorage.removeItem("test.hook");
  });

  it("starts at fallback when nothing usable is stored", () => {
    localStorage.setItem("test.hook", "{corrupt");

    const { result } = renderHook(() => useStoredValue(declaration));

    expect(result.current[0]).toBe("fallback");

    localStorage.removeItem("test.hook");
  });
});
