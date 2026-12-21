import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    env: {
      NODE_ENV: "test",
      AUTH_SECRET: "test-secret-for-vitest-only",
      STUDENT_PASSWORD: "student-test-pass",
      ADMIN_PASSWORD: "admin-test-pass",
    },
  },
});
