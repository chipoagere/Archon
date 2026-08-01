import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  test: {
    // The audit chain tests talk to a real PostgreSQL database. They share one
    // table (`audit_log`) and several of them deliberately corrupt it, so they
    // must not run concurrently with each other.
    include: ["tests/**/*.test.ts"],
    setupFiles: ["./tests/setup/test-env.ts"],
    fileParallelism: false,
    sequence: { concurrent: false },
    testTimeout: 120_000,
    hookTimeout: 300_000,
    reporters: ["verbose"],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./"),
    },
  },
});
