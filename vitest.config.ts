import { readFileSync } from "node:fs";
import path from "node:path";
import { defineConfig } from "vitest/config";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";

export default defineConfig(async () => {
  const migrations = await readD1Migrations(path.join(import.meta.dirname, "migrations"));
  return {
    plugins: [
      // Production bundles .svg as text via the Wrangler `rules` entry; mirror that here
      // (Vite would otherwise turn an .svg import into a data URL).
      {
        name: "svg-as-text",
        enforce: "pre" as const,
        load(id: string) {
          if (!id.includes("?") && id.endsWith(".svg")) return `export default ${JSON.stringify(readFileSync(id, "utf8"))};`;
        },
      },
      cloudflareTest({
        wrangler: { configPath: "./wrangler.jsonc" },
        miniflare: { bindings: { TEST_MIGRATIONS: migrations } },
      }),
    ],
    test: { include: ["test/**/*.test.ts"], setupFiles: ["./test/apply-migrations.ts"] },
  };
});
