// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

window.URL.createObjectURL ??= () => "blob:worker";

describe("asking whether the browser can draw a map", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.restoreAllMocks());

  it("gives the context it tried back, and asks only once", async () => {
    const loseContext = vi.fn();
    const gl = { getExtension: (name: string) => (name === "WEBGL_lose_context" ? { loseContext } : null) };
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(gl as never);
    const { webglAvailable } = await import("./base");
    expect([webglAvailable(), webglAvailable(), webglAvailable()]).toEqual([true, true, true]);
    expect(getContext).toHaveBeenCalledTimes(1);
    expect(loseContext).toHaveBeenCalledTimes(1);
  });

  it("asks again after a no: the browser may have been out of contexts for a moment", async () => {
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    const { webglAvailable } = await import("./base");
    expect(webglAvailable()).toBe(false);
    getContext.mockReturnValue({ getExtension: () => null } as never);
    expect(webglAvailable()).toBe(true);
  });
});
