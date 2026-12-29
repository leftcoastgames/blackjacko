/**
 * The Playwright four-regime matrix (Layer 2): one journey, three browser
 * projects — keyboard (the switch/OS-voice proxy), touch (a phone-shaped context),
 * and structure (roles, names, aria trees, axe) — one worker, one dev server.
 */
import { defineConfig, devices } from "@playwright/test";

/**
 * The four-regime matrix (Layer 2): one journey, three browser projects —
 * keyboard (also the switch/OS-voice proxy), touch (a phone-shaped context
 * with real touch events), and structure (roles, names, aria trees, axe).
 * The voice-intent column of the feature matrix maps to the keyboard path
 * plus the name-addressability tests: OS voice control rides named DOM
 * buttons, and first-party voice stays a pinned future enhancement.
 */
export default defineConfig({
  testDir: "./e2e",
  timeout: 90_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1, // one dev server, one felt at a time — the journeys are chronological
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: "http://localhost:5173",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "npm run dev -- --port 5173 --strictPort",
    url: "http://localhost:5173",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
  projects: [
    { name: "keyboard", use: { ...devices["Desktop Chrome"] } },
    {
      name: "touch",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: 3,
      },
    },
    { name: "structure", use: { ...devices["Desktop Chrome"] } },
  ],
});
