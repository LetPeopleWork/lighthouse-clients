import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { lighthouseSkillsPlugin } from "./lighthouseSkillsPlugin";

const VIRTUAL_ID = "virtual:lighthouse-skills";
const RESOLVED_ID = `\0${VIRTUAL_ID}`;

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

const aSkillsRootWith = (
  folders: Readonly<Record<string, Readonly<Record<string, string>>>>,
): string => {
  const root = mkdtempSync(join(tmpdir(), "lighthouse-skills-load-"));
  roots.push(root);
  for (const [folder, files] of Object.entries(folders)) {
    for (const [path, content] of Object.entries(files)) {
      const target = join(root, folder, path);
      mkdirSync(join(target, ".."), { recursive: true });
      writeFileSync(target, content);
    }
  }
  return root;
};

describe("the skills plugin's answer to the bundler", () => {
  it("answers only the skills import", async () => {
    const plugin = lighthouseSkillsPlugin(aSkillsRootWith({}));

    expect(plugin.name).toBe("lighthouse-skills");
    expect(plugin.resolveId(VIRTUAL_ID)).toBe(RESOLVED_ID);
    expect(plugin.resolveId("./other")).toBeNull();
    expect(await plugin.load("./other")).toBeNull();
  });

  it("fails the build with every broken folder named", async () => {
    const plugin = lighthouseSkillsPlugin(
      aSkillsRootWith({ lighthouse: { "README.md": "x" } }),
    );

    await expect(plugin.load(RESOLVED_ID)).rejects.toThrow(
      [
        "The skill folders under skills/ cannot be built into the MCP server:",
        "  - skills/lighthouse: it has no SKILL.md at its root; add one with the frontmatter name 'lighthouse'",
        "Fix each folder named above and run pnpm build again.",
      ].join("\n"),
    );
  });

  it("fails the build on a rule only the SDK checks, naming the folder", async () => {
    const plugin = lighthouseSkillsPlugin(
      aSkillsRootWith({
        lighthouse: {
          "SKILL.md": `---\nname: lighthouse\ndescription: ${"d".repeat(1025)}\n---\n\nBody.\n`,
        },
      }),
    );

    const refusal = await plugin.load(RESOLVED_ID).then(
      () => "",
      (error: Error) => error.message,
    );

    expect(refusal).toMatch(
      /^The skill folders under skills\/ cannot be built into the MCP server:\n {2}- skills\/lighthouse: \S/u,
    );
    expect(
      refusal.endsWith(
        "\nFix each folder named above and run pnpm build again.",
      ),
    ).toBe(true);
  });
});
