import { configDefaults, defineConfig } from "vitest/config";
import { lighthouseSkillsPlugin } from "./packages/mcp-core/build/lighthouseSkillsPlugin";

export default defineConfig({
  plugins: [
    lighthouseSkillsPlugin(new URL("./skills/", import.meta.url).pathname),
  ],
  resolve: {
    alias: {
      "@letpeoplework/lighthouse-client": new URL(
        "./packages/client/src/index.ts",
        import.meta.url,
      ).pathname,
      "@letpeoplework/lighthouse-cli": new URL(
        "./packages/cli/src/index.ts",
        import.meta.url,
      ).pathname,
      "@letpeoplework/lighthouse-mcp-core": new URL(
        "./packages/mcp-core/src/index.ts",
        import.meta.url,
      ).pathname,
      "@letpeoplework/lighthouse-mcp-http": new URL(
        "./packages/mcp-http/src/index.ts",
        import.meta.url,
      ).pathname,
      "@letpeoplework/lighthouse-mcp-stdio": new URL(
        "./packages/mcp-stdio/src/index.ts",
        import.meta.url,
      ).pathname,
    },
  },
  test: {
    include: [
      "packages/*/src/**/*.test.ts",
      "packages/*/build/**/*.test.ts",
      "skills/**/*.test.ts",
    ],
    // The built tests read dist, so they run after pnpm build, with pnpm test:built.
    exclude: [...configDefaults.exclude, "**/*.built.test.ts"],
    coverage: {
      enabled: false,
    },
  },
});
