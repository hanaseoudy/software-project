import { defineConfig, devices } from "@playwright/test";
import "dotenv/config";

// Browser tests for every requirement in Final_ SP1_Reviewed_Requirements.xlsx (Mandatory + Bonus).
// Each test title starts with its requirement ID; `npm run coverage` lists the IDs without a test.
export default defineConfig({
  testDir: "./tests",
  // Tests share accounts and the shared database, so they run one at a time.
  fullyParallel: false,
  workers: 1,
  retries: 0,
  // A sleeping free Render backend can take about 50 s to answer its first request.
  timeout: 120_000,
  expect: { timeout: 15_000 },
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3001",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
    actionTimeout: 20_000,
    navigationTimeout: 60_000,
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
  ],
});
