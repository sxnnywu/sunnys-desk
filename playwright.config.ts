import { defineConfig } from "@playwright/test";
const baseURL = process.env.DESK_URL || "http://127.0.0.1:3217";
export default defineConfig({
  testDir: "./tests",
  workers: 2,
  use: {
    baseURL,
    storageState: {
      cookies: [],
      origins: [
        {
          origin: baseURL,
          localStorage: [{ name: "desk-fixture", value: "demo" }],
        },
      ],
    },
    channel: process.env.CHROME_CHANNEL || "chrome",
    viewport: { width: 1366, height: 900 },
  },
});
