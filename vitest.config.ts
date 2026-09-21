import { defineConfig } from "vitest/config";
import { resolve } from "node:path";

export default defineConfig({
  esbuild: { jsx: "automatic" },
  test: {
    include: [
      "src/**/*.test.ts",
      "src/**/*.test.tsx",
      "scripts/**/*.test.ts",
      "content/**/*.test.ts",
    ],
    // Only component tests pay for a DOM. Everything else stays on the fast node path;
    // files that need a browser-like environment opt in with a
    // `@vitest-environment jsdom` docblock.
    environment: "node",
    setupFiles: ["./src/test/setup-dom.ts"],
  },
  resolve: { alias: { "@": resolve(__dirname, "./src") } },
});
