import { describe, expect, it } from "vitest";

type FastCheck = typeof import("fast-check");
type Collector = typeof import("./collectServedSkills");
type SkillTree = Readonly<Record<string, Readonly<Record<string, Uint8Array>>>>;
type Outcome = ReturnType<Collector["collectServedSkills"]>;

const loadFastCheck = async (): Promise<FastCheck> => {
  try {
    return await import("fast-check");
  } catch (error) {
    return expect.fail(
      `fast-check could not be loaded (${String(error)}). The skill folder laws are generated properties; ` +
        "add fast-check as a dev dependency of the workspace.",
    );
  }
};

/** The build's check of the skill folders, as the bundler plugin runs it. */
const theBuildsSkillFolderCheck = async (): Promise<
  (tree: SkillTree) => Outcome
> => {
  try {
    const { collectServedSkills } = await import("./collectServedSkills");
    return collectServedSkills;
  } catch (error) {
    return expect.fail(
      `The build has no check of the skill folders (${String(error)}). ` +
        "Without it a broken folder or an evals file would reach the server; add collectServedSkills.",
    );
  }
};

const EVALS = "evals";
const text = (value: string): Uint8Array => new TextEncoder().encode(value);
const skillFile = (name: string): Uint8Array =>
  text(
    `---\nname: ${name}\ndescription: A skill for the build check.\n---\n\nBody.\n`,
  );

type Fault = "none" | "no SKILL.md" | "wrong name" | "dotfile";
const FAULTS: readonly Fault[] = [
  "none",
  "no SKILL.md",
  "wrong name",
  "dotfile",
];

type FolderPlan = {
  readonly name: string;
  readonly fault: Fault;
  readonly references: readonly Uint8Array[];
  readonly evals: readonly {
    readonly path: string;
    readonly bytes: Uint8Array;
  }[];
};

const folderOf = (plan: FolderPlan): Record<string, Uint8Array> => {
  const files: Record<string, Uint8Array> = {};
  if (plan.fault !== "no SKILL.md") {
    files["SKILL.md"] = skillFile(
      plan.fault === "wrong name" ? `${plan.name}-elsewhere` : plan.name,
    );
  }
  plan.references.forEach((bytes, index) => {
    files[`references/guide-${index}.md`] = bytes;
  });
  for (const file of plan.evals) {
    files[`${EVALS}/${file.path}`] = file.bytes;
  }
  if (plan.fault === "dotfile") {
    files[".hidden"] = text("hidden");
  }
  return files;
};

const treeOf = (plans: readonly FolderPlan[]): SkillTree =>
  Object.fromEntries(plans.map((plan) => [plan.name, folderOf(plan)]));

/** Folder plans, the fault of each chosen first so every case is built on purpose. */
const folderPlans = (fc: FastCheck, faults: readonly Fault[], minLength = 0) =>
  fc.uniqueArray(
    fc.record({
      name: fc.stringMatching(/^[a-z]{1,8}(-[a-z]{1,8})?$/),
      fault: fc.constantFrom(...faults),
      references: fc.array(fc.uint8Array({ maxLength: 64 }), { maxLength: 3 }),
      evals: fc.array(
        fc.record({
          path: fc.constantFrom(
            "cases.json",
            "fixtures/a.json",
            "fixtures/b.json",
          ),
          bytes: fc.uint8Array({ maxLength: 64 }),
        }),
        { maxLength: 3 },
      ),
    }),
    { minLength, maxLength: 4, selector: (plan) => plan.name },
  );

const servedPathsExpected = (tree: SkillTree): Record<string, Uint8Array> =>
  Object.fromEntries(
    Object.entries(tree).flatMap(([folder, files]) =>
      Object.entries(files)
        .filter(([path]) => !path.startsWith(`${EVALS}/`))
        .map(([path, bytes]) => [`${folder}/${path}`, bytes]),
    ),
  );

const thenNoEvalsFileIsServed = (outcome: Outcome) => {
  if (outcome.kind !== "built") {
    return;
  }
  const evalsKeys = Object.keys(outcome.files).filter(
    (key) => key.split("/")[1] === EVALS,
  );
  expect(
    evalsKeys,
    "A built skill set served files under a skill's evals/. The evals are for the maintainer only; leave them out.",
  ).toEqual([]);
};

const thenTheBuildServes = (
  outcome: Outcome,
  expected: Record<string, Uint8Array>,
) => {
  expect(
    outcome.kind,
    `A tree of valid skill folders was refused: ${JSON.stringify(outcome)}.`,
  ).toBe("built");
  expect(
    (outcome as Extract<Outcome, { kind: "built" }>).files,
    "The served files must be exactly every folder's files without its evals/, byte for byte.",
  ).toEqual(expected);
};

const thenTheBuildRefusesNaming = (
  outcome: Outcome,
  faultyFolders: readonly string[],
) => {
  expect(
    outcome.kind,
    `Skill folders ${faultyFolders.join(", ")} are broken, but the build went on.`,
  ).toBe("refused");
  const { problems } = outcome as Extract<Outcome, { kind: "refused" }>;
  expect(
    [...new Set(problems.map((problem) => problem.folder))].sort(),
    "The refusal must name every broken folder at once, and only those, so one build run shows all to fix.",
  ).toEqual([...faultyFolders].sort());
  expect(
    problems.every((problem) => problem.message.trim().length > 0),
    "Each problem must say what is wrong with its folder.",
  ).toBe(true);
};

describe("the build's check of the skill folders", () => {
  it("stops the build and names both folders when one has no SKILL.md and another is named apart from its folder", async () => {
    const check = await theBuildsSkillFolderCheck();
    const tree: SkillTree = {
      "flow-coaching": { "SKILL.md": skillFile("flow-coaching") },
      "no-skill-file": { "references/guide.md": text("A guide.") },
      misnamed: { "SKILL.md": skillFile("other-name") },
    };

    const outcome = check(tree);

    thenTheBuildRefusesNaming(outcome, ["misnamed", "no-skill-file"]);
  });

  it("never serves a file under a skill's evals folder (L1)", async () => {
    const [fc, check] = await Promise.all([
      loadFastCheck(),
      theBuildsSkillFolderCheck(),
    ]);
    const onlyEvals: SkillTree = {
      "flow-coaching": {
        "SKILL.md": skillFile("flow-coaching"),
        "evals/cases.json": text("[]"),
      },
    };
    thenTheBuildServes(check(onlyEvals), {
      "flow-coaching/SKILL.md": skillFile("flow-coaching"),
    });

    fc.assert(
      fc.property(folderPlans(fc, FAULTS), (plans) => {
        thenNoEvalsFileIsServed(check(treeOf(plans)));
      }),
    );
  });

  it("serves exactly every file of valid skill folders except their evals (L2)", async () => {
    const [fc, check] = await Promise.all([
      loadFastCheck(),
      theBuildsSkillFolderCheck(),
    ]);
    const withReferencesAndEvals = treeOf([
      {
        name: "flow-coaching",
        fault: "none",
        references: [text("One."), text("Two.")],
        evals: [{ path: "fixtures/a.json", bytes: text("{}") }],
      },
    ]);
    thenTheBuildServes(
      check(withReferencesAndEvals),
      servedPathsExpected(withReferencesAndEvals),
    );

    fc.assert(
      fc.property(folderPlans(fc, ["none"]), (plans) => {
        const tree = treeOf(plans);
        thenTheBuildServes(check(tree), servedPathsExpected(tree));
      }),
    );
  });

  it("refuses a build that has broken folders, naming every broken folder and only those (L3)", async () => {
    const [fc, check] = await Promise.all([
      loadFastCheck(),
      theBuildsSkillFolderCheck(),
    ]);

    fc.assert(
      fc.property(
        fc
          .tuple(
            fc.constantFrom<Fault>("no SKILL.md", "wrong name", "dotfile"),
            folderPlans(fc, FAULTS, 1),
          )
          .map(([fault, [first, ...rest]]) => [
            { ...(first as FolderPlan), fault },
            ...rest,
          ]),
        (plans) => {
          thenTheBuildRefusesNaming(
            check(treeOf(plans)),
            plans
              .filter((plan) => plan.fault !== "none")
              .map((plan) => plan.name),
          );
        },
      ),
    );
  });

  it("reads a SKILL.md saved with Windows line endings the same as one saved with Unix line endings", async () => {
    const check = await theBuildsSkillFolderCheck();
    const windowsSkillFile = text(
      "---\r\nname: flow-coaching\r\ndescription: A skill for the build check.\r\n---\r\n\r\nBody.\r\n",
    );

    const outcome = check({
      "flow-coaching": { "SKILL.md": windowsSkillFile },
    });

    thenTheBuildServes(outcome, { "flow-coaching/SKILL.md": windowsSkillFile });
  });
});
