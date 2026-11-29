import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import type { SkillTree } from "./collectServedSkills.ts";

const filesOf = (folder: string): Record<string, Uint8Array> =>
  Object.fromEntries(
    readdirSync(folder, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => {
        const file = join(entry.parentPath, entry.name);
        return [
          relative(folder, file).split(sep).join("/"),
          new Uint8Array(readFileSync(file)),
        ];
      }),
  );

/** Every folder under `skillsRoot` with the bytes of each file in it, as the build's folder check takes them. */
export const readSkillTree = (skillsRoot: string): SkillTree =>
  Object.fromEntries(
    readdirSync(skillsRoot, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => [entry.name, filesOf(join(skillsRoot, entry.name))]),
  );
