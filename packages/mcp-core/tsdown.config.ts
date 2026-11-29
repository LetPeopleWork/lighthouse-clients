import { defineConfig } from "tsdown";
import { lighthouseSkillsPlugin } from "./build/lighthouseSkillsPlugin.ts";

export default defineConfig({
  entry: { index: "src/index.ts" },
  format: ["esm", "cjs"],
  dts: { sourcemap: false },
  sourcemap: false,
  clean: true,
  fixedExtension: false,
  plugins: [
    lighthouseSkillsPlugin(new URL("../../skills/", import.meta.url).pathname),
  ],
});
