import type { SkillFolderProblem } from "./skillFolderProblem.ts";

/**
 * The build's answer for the skill folders: every file to serve, keyed `<skill>/<path>`, or every broken
 * folder at once, so one build run shows all there is to fix.
 */
export type ServedSkills =
  | {
      readonly kind: "built";
      readonly files: Readonly<Record<string, Uint8Array>>;
    }
  | {
      readonly kind: "refused";
      readonly problems: readonly SkillFolderProblem[];
    };
