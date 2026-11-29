import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

type ClientModule = typeof import("@modelcontextprotocol/client");
type StdioModule = typeof import("@modelcontextprotocol/client/stdio");
type SkillsModule = typeof import("@modelcontextprotocol/client/ext/skills");
type Skill = import("@modelcontextprotocol/client/ext/skills").Skill;

const REPOSITORY = new URL("../", import.meta.url).pathname;
const SKILLS_ROOT = join(REPOSITORY, "skills");
const BUILT_BIN = join(REPOSITORY, "packages/mcp-stdio/dist/bin.js");
const PACK_SKILLS = join(REPOSITORY, "scripts/pack-skills.sh");

const loadTheAssistantSide = async (): Promise<{
  readonly client: ClientModule;
  readonly stdio: StdioModule;
  readonly skills: SkillsModule;
}> => {
  try {
    return {
      client: await import("@modelcontextprotocol/client"),
      stdio: await import("@modelcontextprotocol/client/stdio"),
      skills: await import("@modelcontextprotocol/client/ext/skills"),
    };
  } catch (error) {
    return expect.fail(
      `The assistant's MCP client of SDK v2 could not be loaded (${String(error)}). ` +
        "Add @modelcontextprotocol/client as a test dependency with the move to SDK v2.",
    );
  }
};

const cleanUp: (() => Promise<void> | void)[] = [];

afterEach(async () => {
  for (const step of cleanUp.splice(0)) {
    await step();
  }
});

const run = (tool: string, args: readonly string[]): Buffer => {
  try {
    return execFileSync(tool, args, { maxBuffer: 64 * 1024 * 1024 });
  } catch (error) {
    return expect.fail(
      `${tool} ${args.join(" ")} failed (${String(error)}). The zips are made with bash, zip and unzip; install them.`,
    );
  }
};

/** The zips the release ships, packed by the real pack-skills.sh from this commit. */
const theReleaseZips = (): string => {
  const outDir = mkdtempSync(join(tmpdir(), "skill-zips-"));
  cleanUp.push(() => rmSync(outDir, { recursive: true, force: true }));
  run("bash", [PACK_SKILLS, outDir]);
  return outDir;
};

const zipOf = (outDir: string, name: string): string => {
  const zip = join(outDir, `${name}-skill.zip`);
  expect(existsSync(zip), `pack-skills.sh made no ${name}-skill.zip.`).toBe(
    true,
  );
  return zip;
};

const entriesOf = (zip: string): string[] =>
  run("unzip", ["-Z1", zip])
    .toString("utf8")
    .split("\n")
    .filter((entry) => entry.length > 0 && !entry.endsWith("/"))
    .sort();

const anAssistantOnTheBuiltServer = async () => {
  expect(
    existsSync(BUILT_BIN),
    `${BUILT_BIN} does not exist. Run pnpm build before the built tests.`,
  ).toBe(true);
  const sdk = await loadTheAssistantSide();
  const client = new sdk.client.Client({
    name: "skills-zip-parity-test",
    version: "0.0.0",
  });
  await client.connect(
    new sdk.stdio.StdioClientTransport({
      command: process.execPath,
      args: [BUILT_BIN],
      env: { LIGHTHOUSE_URL: "http://127.0.0.1:5000" },
      stderr: "ignore",
    }),
  );
  cleanUp.push(() => client.close());
  return new sdk.skills.SkillsClient(client);
};

const servedPathsOf = (skill: Skill): string[] => {
  const base = skill.uri.slice(0, skill.uri.length - "SKILL.md".length);
  expect(Array.isArray(skill.resources)).toBe(true);
  return (skill.resources as Exclude<Skill["resources"], "dynamic">)
    .map((entry) => entry.uri.slice(base.length))
    .sort();
};

describe("the skills a built server serves", () => {
  it("are, for every skill, exactly the files of that skill's release zip, byte for byte", async () => {
    const folders = readdirSync(SKILLS_ROOT, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
    const outDir = theReleaseZips();
    const skills = await anAssistantOnTheBuiltServer();

    const { skills: listed } = await skills.list();

    expect(
      listed.map((skill) => skill.frontmatter.name).sort(),
      "The built server must serve one skill per release zip.",
    ).toEqual(folders);
    for (const name of folders) {
      const zip = zipOf(outDir, name);
      const listedSkill = listed.find(
        (skill) => skill.frontmatter.name === name,
      ) as Skill;
      const { skill } = await skills.get(listedSkill.uri);
      const entries = entriesOf(zip);
      expect(
        servedPathsOf(skill),
        `Skill ${name} serves other files than its zip holds. Served and zipped skills follow the same folder rules.`,
      ).toEqual(entries);
      for (const entry of entries) {
        const served = await skills.read(skill, entry);
        expect(
          Buffer.from(served.bytes).equals(run("unzip", ["-p", zip, entry])),
          `${name}/${entry} is served with other bytes than its zip holds.`,
        ).toBe(true);
      }
    }
  });
});
