import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
  },
  resolve: {
    // Mirror the tsconfig "@/*" path alias so tests can import "@/lib/..."
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
});
