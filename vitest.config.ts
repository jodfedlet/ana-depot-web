import path from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

/**
 * Unit + component tests. `*.test.ts` run in Node (pure logic); `*.test.tsx` run in jsdom with React Testing Library.
 * VITE_API_BASE_URL is a fixed absolute origin so request URLs are asserted exactly (no network: tests stub fetch).
 */
export default defineConfig({
  plugins: [react()],
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: {
    include: ["src/**/*.test.{ts,tsx}"],
    environment: "node",
    setupFiles: ["./vitest.setup.ts"],
    env: {
      VITE_API_BASE_URL: "https://api.test.example",
      VITE_SUPABASE_URL: "https://supabase.test.example",
      VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
      VITE_SITE_URL: "https://shop.test.example",
    },
    // Measured with `vitest run --coverage` (npm run test:unit). Every source file counts, tested or not (`all` is the default): only tests, type-only
    // declarations and test fixtures are left out. The gate is testing/coverage-gate.mjs against the floor recorded in testing/coverage-thresholds.json.
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      exclude: ["src/**/*.test.{ts,tsx}", "src/**/*.d.ts", "src/lib/api/fixtures.ts"],
      reporter: ["text-summary", "json-summary", "html", "lcov"],
      reportsDirectory: process.env.VITEST_COVERAGE_DIR ?? "coverage",
    },
  },
});
