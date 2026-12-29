/**
 * Vitest config: the node environment by default (the pure-logic battery keeps
 * file-URL imports and isolation), jsdom files carry their own docblock since
 * vitest 5 dropped environment globs, and the canvas setup stubs Phaser's probes.
 */
/// <reference types="vitest" />
import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // node by default — the pure-logic battery (core, sims) keeps file URLs
    // and import-time isolation; files that need jsdom carry their own
    // `// @vitest-environment jsdom` docblock (vitest 5 dropped the globs).
    environment: "node",
    // Phaser's import-time device probes need a 2D context jsdom lacks
    setupFiles: ["./tests/setup/dom-canvas.ts"],
    include: ["tests/**/*.test.ts"],
    exclude: [...configDefaults.exclude, "experimental/**"],
    reporters: ["default"],
  },
});
