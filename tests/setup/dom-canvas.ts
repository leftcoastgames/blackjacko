/**
 * The canvas stub — jsdom ships no 2D context, and Phaser's import-time
 * device probes (CanvasFeatures) demand one. The fx battery's beforeAll stub,
 * hoisted to a setup file so every jsdom file shares it: a Proxy that answers
 * any context method and never throws. Inert under the node environment.
 */
if (typeof HTMLCanvasElement !== "undefined") {
  const stub: Record<string, unknown> = {
    getImageData: () => ({ data: [10, 20, 30, 255] }),
    measureText: () => ({ width: 10 }),
    createLinearGradient: () => ({ addColorStop: () => {} }),
    createRadialGradient: () => ({ addColorStop: () => {} }),
  };
  const ctx = new Proxy(stub, {
    get: (t, p) => {
      const k = p as string;
      return k in t ? t[k] : () => undefined;
    },
    set: (t, p, v) => {
      (t as Record<string, unknown>)[p as string] = v;
      return true;
    },
  });
  const real = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function patched(
    this: HTMLCanvasElement,
    ...args: Parameters<typeof real>
  ): ReturnType<typeof real> {
    const native = real.apply(this, args);
    if (native) return native;
    return ctx as unknown as ReturnType<typeof real>;
  } as typeof HTMLCanvasElement.prototype.getContext;
}
