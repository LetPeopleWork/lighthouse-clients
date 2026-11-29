import { defineConfig } from "vitest/config";

// The built tests run against what was published: the packages' dist, with no source aliases and no skills plugin.
export default defineConfig({
  test: {
    include: ["packages/*/src/**/*.built.test.ts", "skills/**/*.built.test.ts"],
    coverage: {
      enabled: false,
    },
  },
});
