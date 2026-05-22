import { defineConfig } from "vitest/config";

// Integration tests require a running database. When DATABASE_URL is absent,
// include no files so vitest exits 0 via passWithNoTests.
const hasDatabase = !!process.env.DATABASE_URL;

export default defineConfig({
  test: {
    globals: true,
    environment: "node",
    include: hasDatabase ? ["src/**/*.integration.test.ts"] : [],
    exclude: ["**/node_modules/**", "**/dist/**"],
    passWithNoTests: true,
    pool: "forks",
    poolOptions: {
      forks: {
        minForks: 1,
        maxForks: Number(process.env.VITEST_MAX_FORKS ?? 2),
      },
    },
    reporters: ["default", "./src/test-reporter.ts"],
    coverage: {
      provider: "v8",
      reportsDirectory: "coverage",
      reporter: ["text", "json", "lcov"],
      include: ["src/**/*.ts"],
      exclude: ["src/**/*.test.ts", "src/test-reporter.ts"],
    },
  },
});
