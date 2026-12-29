/**
 * Vite config: base '/', the host-exposed dev server, and the watch-ignore
 * that keeps the e2e tier's artifact writes (traces, reports, axe reports)
 * from reloading a connected game mid-journey — a reload resets the transcript.
 */
import { defineConfig } from "vite";

export default defineConfig({
  base: "/",
  server: {
    host: true,
    // the e2e tier's artifact writes (traces, reports) must never reload a
    // connected game mid-journey — a reload resets the spoken transcript and
    // the felt, and the journeys starve (the naked-bar class: infra the
    // unit battery cannot see)
    watch: {
      ignored: ["**/test-results/**", "**/playwright-report/**", "**/axe-report/**"],
    },
  },
});
