import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "tests",
  forbidOnly: !!process.env.CI,
  fullyParallel: true,
  workers: 4,
  timeout: 120_000,
  reporter: "list",
  use: { actionTimeout: 30_000, navigationTimeout: 30_000 },
});
