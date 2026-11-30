import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/unit/**/*.spec.ts", "tests/api/**/*.spec.ts", "tests/pages/**/*.spec.ts"],
    setupFiles: ["tests/pages/setup.ts"],
    testTimeout: 30000,
    hookTimeout: 30000,
    reporters: ["default"]
  }
});