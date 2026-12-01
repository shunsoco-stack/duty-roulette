import { defineConfig } from "@playwright/test";

const host = "127.0.0.1";
const port = 3215;
const baseURL = `http://${host}:${port}`;

export default defineConfig({
  testDir: "./browser-tests",
  outputDir: ".cache/playwright",
  use: {
    baseURL,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: "reduce",
  },
  projects: [
    { name: "chromium", use: { browserName: "chromium" } },
    { name: "webkit", use: { browserName: "webkit" } },
  ],
  webServer: {
    command: `npm run dev -- --hostname ${host} --port ${port}`,
    url: baseURL,
    env: { NEXT_TELEMETRY_DISABLED: "1" },
  },
});
