import { describe, expect, it } from "vitest";
import { collectServedSkills } from "./collectServedSkills";

const text = (value: string): Uint8Array => new TextEncoder().encode(value);
const namedSkillFile = (name: string): Uint8Array =>
  text(`---\nname: ${name}\ndescription: A skill.\n---\n\nBody.\n`);
const aFolderNamed = (name: string): Record<string, Uint8Array> => ({
  "SKILL.md": namedSkillFile(name),
});
const NOT_A_SKILL_NAME =
  "the folder name is not a skill name; use 1 to 64 lowercase letters, digits and single hyphens";

const problemsOf = (
  tree: Readonly<Record<string, Readonly<Record<string, Uint8Array>>>>,
) => {
  const outcome = collectServedSkills(tree);
  return outcome.kind === "refused" ? outcome.problems : [];
};

describe("the skill name the build accepts for a folder", () => {
  it("accepts a name of 64 characters and refuses one of 65", () => {
    const longest = "a".repeat(64);
    const tooLong = "a".repeat(65);

    expect(problemsOf({ [longest]: aFolderNamed(longest) })).toEqual([]);
    expect(problemsOf({ [tooLong]: aFolderNamed(tooLong) })).toEqual([
      { folder: tooLong, message: NOT_A_SKILL_NAME },
    ]);
  });

  it.each(["Xlighthouse", "lighthouse_X"])(
    "refuses %s, which is a skill name only in part",
    (folder) => {
      expect(problemsOf({ [folder]: aFolderNamed(folder) })).toEqual([
        { folder, message: NOT_A_SKILL_NAME },
      ]);
    },
  );
});

describe("the frontmatter name the build reads from SKILL.md", () => {
  const declaredAs = (skillFile: string) =>
    problemsOf({ lighthouse: { "SKILL.md": text(skillFile) } });
  const namedButShipsAsLighthouse = (declared: string) => [
    {
      folder: "lighthouse",
      message: `its SKILL.md is named '${declared}', but the folder ships as 'lighthouse'; set the frontmatter name to 'lighthouse' or rename the folder`,
    },
  ];

  it("reads a name only inside a frontmatter that opens the file", () => {
    expect(declaredAs("Title\nname: lighthouse\n")).toEqual(
      namedButShipsAsLighthouse(""),
    );
  });

  it("reads no name after the closing fence", () => {
    expect(
      declaredAs("---\ndescription: A skill.\n---\nname: lighthouse\n"),
    ).toEqual(namedButShipsAsLighthouse(""));
  });

  it("reads the name on the last line of a frontmatter that never closes", () => {
    expect(declaredAs("---\ndescription: A skill.\nname: lighthouse")).toEqual(
      [],
    );
  });

  it("refuses a frontmatter with no name line, rather than failing", () => {
    expect(declaredAs("---\ndescription: A skill.\n---\n")).toEqual(
      namedButShipsAsLighthouse(""),
    );
  });

  it("names the name it read when it is not the folder's", () => {
    expect(declaredAs("---\nname: forecasting\n---\n")).toEqual(
      namedButShipsAsLighthouse("forecasting"),
    );
  });

  it("says SKILL.md is missing when the folder has none", () => {
    expect(problemsOf({ lighthouse: { "README.md": text("x") } })).toEqual([
      {
        folder: "lighthouse",
        message:
          "it has no SKILL.md at its root; add one with the frontmatter name 'lighthouse'",
      },
    ]);
  });
});

describe("the dotfiles the build refuses", () => {
  it("refuses a dotfile in a subfolder and names it", () => {
    expect(
      problemsOf({
        lighthouse: {
          ...aFolderNamed("lighthouse"),
          "references/.notes": text("x"),
        },
      }),
    ).toEqual([
      {
        folder: "lighthouse",
        message:
          "it holds references/.notes; the zip would carry a file whose name starts with '.', but an MCP host never gets one, so remove it",
      },
    ]);
  });

  it("ignores a dotfile under evals/, which is not served", () => {
    expect(
      collectServedSkills({
        lighthouse: {
          ...aFolderNamed("lighthouse"),
          "evals/.cache": text("x"),
        },
      }).kind,
    ).toBe("built");
  });
});

describe("the order of the served files", () => {
  it("keys the served files in path order, whatever order the folders were read in", () => {
    const outcome = collectServedSkills({
      zeta: { ...aFolderNamed("zeta"), "references/b.md": text("b") },
      alpha: aFolderNamed("alpha"),
      mid: { "references/a.md": text("a"), ...aFolderNamed("mid") },
    });

    expect(outcome.kind === "built" ? Object.keys(outcome.files) : []).toEqual([
      "alpha/SKILL.md",
      "mid/SKILL.md",
      "mid/references/a.md",
      "zeta/SKILL.md",
      "zeta/references/b.md",
    ]);
  });
});
