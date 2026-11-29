import {
  memorySkillFiles,
  SkillCatalogError,
  SkillsExtension,
} from "@modelcontextprotocol/server/ext/skills";
import { SERVED_SKILL_RULES } from "../src/servedSkillRules.ts";
import { collectServedSkills } from "./collectServedSkills.ts";
import { readSkillTree } from "./readSkillTree.ts";
import type { SkillFolderProblem } from "./skillFolderProblem.ts";

const VIRTUAL_ID = "virtual:lighthouse-skills";
const RESOLVED_ID = `\0${VIRTUAL_ID}`;
const SKILL_URI_SCHEME = "skill://";

/** The part of a Vite or Rolldown plugin this one uses; both bundlers accept it. */
export type LighthouseSkillsPlugin = {
  readonly name: string;
  resolveId(id: string): string | null;
  load(id: string): Promise<string | null>;
};

const folderOfSdkPath = (path: string): string =>
  path.replace(SKILL_URI_SCHEME, "").split("/")[0] ?? path;

const refusal = (problems: readonly SkillFolderProblem[]): Error =>
  new Error(
    [
      "The skill folders under skills/ cannot be built into the MCP server:",
      ...problems.map(
        (problem) => `  - skills/${problem.folder}: ${problem.message}`,
      ),
      "Fix each folder named above and run pnpm build again.",
    ].join("\n"),
  );

// The SDK checks rules the folder check does not, such as a description of at most 1024 characters. With the
// server's own rules it would refuse at server start, so the build asks it first and fails here instead.
const sdkProblemsOf = async (
  files: Readonly<Record<string, Uint8Array>>,
): Promise<readonly SkillFolderProblem[]> => {
  try {
    await SkillsExtension.load(memorySkillFiles({ ...files }), {
      ...SERVED_SKILL_RULES,
      onWarning: () => undefined,
    });
    return [];
  } catch (error) {
    if (!SkillCatalogError.isInstance(error)) {
      throw error;
    }
    return error.problems.map((problem) => ({
      folder: folderOfSdkPath(problem.path),
      message: problem.message,
    }));
  }
};

const moduleSourceOf = (files: Readonly<Record<string, Uint8Array>>): string =>
  [
    "const bytesOf = (base64) => Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));",
    "export default Object.freeze({",
    ...Object.entries(files).map(
      ([path, bytes]) =>
        `  ${JSON.stringify(path)}: bytesOf(${JSON.stringify(Buffer.from(bytes).toString("base64"))}),`,
    ),
    "});",
    "",
  ].join("\n");

/**
 * Answers `import "virtual:lighthouse-skills"` with every served file of the skill folders under
 * `skillsRoot`, so a new skill folder reaches the server with the next build and no code change.
 */
export const lighthouseSkillsPlugin = (
  skillsRoot: string,
): LighthouseSkillsPlugin => ({
  name: "lighthouse-skills",
  resolveId: (id) => (id === VIRTUAL_ID ? RESOLVED_ID : null),
  load: async (id) => {
    if (id !== RESOLVED_ID) {
      return null;
    }
    const served = collectServedSkills(readSkillTree(skillsRoot));
    if (served.kind === "refused") {
      throw refusal(served.problems);
    }
    const sdkProblems = await sdkProblemsOf(served.files);
    if (sdkProblems.length > 0) {
      throw refusal(sdkProblems);
    }
    return moduleSourceOf(served.files);
  },
});
