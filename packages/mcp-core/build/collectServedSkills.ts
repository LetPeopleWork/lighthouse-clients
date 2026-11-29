/** One folder per skill: the folder name, then each file's path inside it (`/`-separated) with its bytes. */
export type SkillTree = Readonly<
  Record<string, Readonly<Record<string, Uint8Array>>>
>;

/** What is wrong with one skill folder, named so the build output points at it. */
export type SkillFolderProblem = {
  readonly folder: string;
  readonly message: string;
};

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

const SKILL_FILE = "SKILL.md";
const EVALS_PREFIX = "evals/";
const FRONTMATTER_FENCE = "---";
const NAME_KEY = "name:";
const MAX_NAME_LENGTH = 64;
const SKILL_NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/u;

// Read the way scripts/pack-skills.sh reads it, so the zip and the served skill accept the same folders.
const frontmatterNameOf = (skillFile: Uint8Array): string | undefined => {
  const [opening, ...rest] = new TextDecoder().decode(skillFile).split("\n");
  if (opening !== FRONTMATTER_FENCE) {
    return undefined;
  }
  const closing = rest.indexOf(FRONTMATTER_FENCE);
  const block = closing === -1 ? rest : rest.slice(0, closing);
  return block
    .find((line) => line.startsWith(NAME_KEY))
    ?.slice(NAME_KEY.length)
    .trim();
};

const isServed = (path: string): boolean => !path.startsWith(EVALS_PREFIX);

const isDotfile = (path: string): boolean =>
  path.split("/").some((segment) => segment.startsWith("."));

const nameProblemsOf = (folder: string): readonly string[] =>
  SKILL_NAME.test(folder) && folder.length <= MAX_NAME_LENGTH
    ? []
    : [
        `the folder name is not a skill name; use 1 to ${MAX_NAME_LENGTH} lowercase letters, digits and single hyphens`,
      ];

const skillFileProblemsOf = (
  folder: string,
  files: Readonly<Record<string, Uint8Array>>,
): readonly string[] => {
  const skillFile = files[SKILL_FILE];
  if (skillFile === undefined) {
    return [
      `it has no ${SKILL_FILE} at its root; add one with the frontmatter name '${folder}'`,
    ];
  }
  const declared = frontmatterNameOf(skillFile);
  return declared === folder
    ? []
    : [
        `its ${SKILL_FILE} is named '${declared ?? ""}', but the folder ships as '${folder}'; set the frontmatter name to '${folder}' or rename the folder`,
      ];
};

const dotfileProblemsOf = (
  servedPaths: readonly string[],
): readonly string[] => {
  const dotfiles = servedPaths.filter(isDotfile);
  return dotfiles.length === 0
    ? []
    : [
        `it holds ${dotfiles.join(", ")}; the zip would carry a file whose name starts with '.', but an MCP host never gets one, so remove it`,
      ];
};

const problemsOfFolder = (
  folder: string,
  files: Readonly<Record<string, Uint8Array>>,
): readonly SkillFolderProblem[] =>
  [
    ...nameProblemsOf(folder),
    ...skillFileProblemsOf(folder, files),
    ...dotfileProblemsOf(Object.keys(files).filter(isServed)),
  ].map((message) => ({ folder, message }));

const byKey = (
  [left]: readonly [string, Uint8Array],
  [right]: readonly [string, Uint8Array],
): number => {
  if (left === right) {
    return 0;
  }
  return left < right ? -1 : 1;
};

const servedFilesOf = (tree: SkillTree): Readonly<Record<string, Uint8Array>> =>
  Object.fromEntries(
    Object.entries(tree)
      .flatMap(([folder, files]) =>
        Object.entries(files)
          .filter(([path]) => isServed(path))
          .map(([path, bytes]) => [`${folder}/${path}`, bytes] as const),
      )
      .sort(byKey),
  );

/**
 * Decides which skill files a server serves: every file of every skill folder but its evals/, provided each
 * folder has a valid skill name, a SKILL.md named after it and no dotfile; otherwise every broken folder.
 */
export const collectServedSkills = (tree: SkillTree): ServedSkills => {
  const problems = Object.entries(tree).flatMap(([folder, files]) =>
    problemsOfFolder(folder, files),
  );
  return problems.length === 0
    ? { kind: "built", files: servedFilesOf(tree) }
    : { kind: "refused", problems };
};
