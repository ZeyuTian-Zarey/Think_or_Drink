import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests/browser",
  fullyParallel: false,
  workers: 1,
  timeout: 45000,
  use: {
    baseURL: "http://127.0.0.1:32148",
    headless: true,
    launchOptions: process.env.CHROMIUM_PATH
      ? { executablePath: process.env.CHROMIUM_PATH, args: ["--no-sandbox"] }
      : undefined,
  },
  outputDir: ".test-artifacts/results",
  reporter: "list",
  webServer: {
    command: "npm start",
    url: "http://127.0.0.1:32148/api/health",
    env: { PORT: "32148", NODE_ENV: "production" },
    reuseExistingServer: false,
    timeout: 15000,
  },
});
