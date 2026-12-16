import { defineConfig } from "@playwright/test";

/**
 * Smoke test against a running deployment (the demo needs the real Supabase backend with the seeded demo user).
 *   E2E_BASE_URL=https://transactly-demo.vercel.app npx playwright test
 * Without E2E_BASE_URL the tests are skipped.
 */
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  reporter: [["list"]],
  use: { baseURL: process.env.E2E_BASE_URL, viewport: { width: 1280, height: 900 } },
});
