import { defineConfig } from "@playwright/test";

// Two throwaway copies of the Worker (state in e2e/.state*, wiped every run):
//  - 8798: Access check bypassed (ACCESS_JWT_OPTIONAL=1), for the user flows. Migrations are applied first.
//  - 8797: Access check on and no token, to prove the app fails closed.
// Uses the installed Google Chrome so no browser download is needed. `--var` overrides any local .dev.vars.
export const OPEN = "http://localhost:8798";
export const CLOSED = "http://localhost:8797";

export default defineConfig({
  testDir: "./tests",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  reporter: [["list"]],
  use: { baseURL: OPEN, channel: "chrome", headless: true, screenshot: "only-on-failure", trace: "retain-on-failure" },
  outputDir: ".state/test-results",
  webServer: [
    {
      command:
        "rm -rf e2e/.state/open && npx wrangler d1 migrations apply manor-inventory --local --persist-to e2e/.state/open >/dev/null && " +
        "npx wrangler dev --port 8798 --persist-to e2e/.state/open --var ACCESS_JWT_OPTIONAL:1",
      cwd: "..",
      url: `${OPEN}/healthz`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command: "rm -rf e2e/.state/closed && npx wrangler dev --port 8797 --persist-to e2e/.state/closed --var ACCESS_JWT_OPTIONAL:0",
      cwd: "..",
      url: `${CLOSED}/healthz`, // answers 401, which Playwright counts as up
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
