import { createHash } from "node:crypto";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { lighthouseSkillsPlugin } from "./lighthouseSkillsPlugin";

const REPOSITORY_SKILLS = new URL("../../../skills/", import.meta.url).pathname;
const EVALS_FOLDER = "evals";
const NEW_SKILL = "lighthouse-new";
const NEW_REFERENCE = "references/extra.md";
const NEW_REFERENCE_BYTES = new Uint8Array([0, 255, 10, 13, 128, 7, 42]);
const NEW_SKILL_TEXT = `---\nname: ${NEW_SKILL}\ndescription: A skill added after the server was written.\n---\n\nBody.\n`;

const scratchRoots: string[] = [];
const connections: { close(): Promise<void> }[] = [];

afterEach(async () => {
  for (const connection of connections.splice(0)) {
    await connection.close();
  }
  for (const root of scratchRoots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

/** The sha256 of every file under a folder, by path, so a changed byte shows and not only a changed name. */
const bytesOfEveryFileUnder = (folder: string): Record<string, string> =>
  Object.fromEntries(
    filesUnder(folder).map((path) => [
      path,
      createHash("sha256")
        .update(readFileSync(join(folder, path)))
        .digest("hex"),
    ]),
  );

const filesUnder = (folder: string): string[] =>
  readdirSync(folder, { recursive: true, encoding: "utf8" })
    .filter((entry) => statSync(join(folder, entry)).isFile())
    .map((entry) => entry.split(sep).join("/"))
    .sort();

/** A scratch copy of the repository's skills/ folder, so the test never touches the real one. */
const aCopyOfTheRepositorySkills = (): {
  readonly scratch: string;
  readonly skillsRoot: string;
} => {
  const scratch = mkdtempSync(join(tmpdir(), "lighthouse-skills-root-"));
  scratchRoots.push(scratch);
  const skillsRoot = join(scratch, "skills");
  cpSync(REPOSITORY_SKILLS, skillsRoot, {
    recursive: true,
    filter: (source) => !source.endsWith(".test.ts"),
  });
  return { scratch, skillsRoot };
};

const withTheNewSkillFolderAdded = (skillsRoot: string): void => {
  mkdirSync(join(skillsRoot, NEW_SKILL, "references"), { recursive: true });
  writeFileSync(join(skillsRoot, NEW_SKILL, "SKILL.md"), NEW_SKILL_TEXT);
  writeFileSync(
    join(skillsRoot, NEW_SKILL, NEW_REFERENCE),
    NEW_REFERENCE_BYTES,
  );
  mkdirSync(join(skillsRoot, NEW_SKILL, EVALS_FOLDER), { recursive: true });
  writeFileSync(join(skillsRoot, NEW_SKILL, EVALS_FOLDER, "evals.json"), "{}");
};

/** Builds a one-line entry that imports the skills module with the plugin pointed at `skillsRoot`, and loads the output. */
const theBuiltSkillFiles = async (
  scratch: string,
  skillsRoot: string,
): Promise<Readonly<Record<string, Uint8Array>>> => {
  const { build } = await import("tsdown");
  const entry = join(scratch, "entry.ts");
  writeFileSync(
    entry,
    'import files from "virtual:lighthouse-skills";\nexport default files;\n',
  );
  const outDir = join(scratch, "out");
  await build({
    config: false,
    cwd: scratch,
    entry: { entry },
    format: ["esm"],
    dts: false,
    sourcemap: false,
    clean: true,
    outDir,
    logLevel: "silent",
    plugins: [lighthouseSkillsPlugin(skillsRoot)] as never,
  });
  const output = readdirSync(outDir).find((name) => /\.m?js$/.test(name));
  expect(
    output,
    "The build produced no JavaScript for the entry. The plugin must answer the skills import so the bundle builds.",
  ).toBeDefined();
  const module = (await import(
    pathToFileURL(join(outDir, output as string)).href
  )) as { readonly default: Readonly<Record<string, Uint8Array>> };
  return module.default;
};

type SkillSummary = {
  readonly uri: string;
  readonly frontmatter: { readonly name: string };
};

/** An MCP client connected, in memory, to a server that serves the built skill files. */
const anAssistantConnectedToAServerBuiltFrom = async (
  files: Readonly<Record<string, Uint8Array>>,
) => {
  const server = await import("@modelcontextprotocol/server");
  const serverSkills = await import("@modelcontextprotocol/server/ext/skills");
  const client = await import("@modelcontextprotocol/client");
  const clientSkills = await import("@modelcontextprotocol/client/ext/skills");
  const mcpServer = new server.McpServer({
    name: "skills-build",
    version: "0.0.0",
  });
  (
    await serverSkills.SkillsExtension.load(
      serverSkills.memorySkillFiles({ ...files }),
      { strict: true },
    )
  ).attach(mcpServer);
  const [clientSide, serverSide] = server.InMemoryTransport.createLinkedPair();
  await mcpServer.connect(serverSide);
  const mcpClient = new client.Client({ name: "assistant", version: "0.0.0" });
  await mcpClient.connect(clientSide);
  connections.push(mcpClient, mcpServer);
  return new clientSkills.SkillsClient(mcpClient);
};

describe("the skills the Lighthouse MCP server is built with", () => {
  it("serve a skill folder added to skills/ with no change to the server code", async () => {
    const { scratch, skillsRoot } = aCopyOfTheRepositorySkills();
    const repositoryBefore = bytesOfEveryFileUnder(REPOSITORY_SKILLS);
    const repositoryNewFolderExisted =
      readdirSync(REPOSITORY_SKILLS).includes(NEW_SKILL);
    withTheNewSkillFolderAdded(skillsRoot);

    const files = await theBuiltSkillFiles(scratch, skillsRoot);
    const assistant = await anAssistantConnectedToAServerBuiltFrom(files);
    const listed = (await assistant.list()).skills as SkillSummary[];

    const foldersOfTheRoot = readdirSync(skillsRoot, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
    expect(
      listed.map((skill) => skill.frontmatter.name).sort(),
      "The skills an assistant lists must be every folder of the skills root the build was given, the new one included. " +
        "Read the folders from the root at build time, not from a fixed list or from the repository's own skills/.",
    ).toEqual(foldersOfTheRoot);
    expect(foldersOfTheRoot).toContain(NEW_SKILL);

    const added = listed.find((skill) => skill.frontmatter.name === NEW_SKILL);
    const { skill } = await assistant.get((added as SkillSummary).uri);
    const text = await assistant.read(skill, "SKILL.md");
    const reference = await assistant.read(skill, NEW_REFERENCE);
    expect(
      Buffer.from(text.bytes).toString("utf8"),
      "The new skill's SKILL.md must read back byte for byte as it was written into its folder.",
    ).toBe(NEW_SKILL_TEXT);
    expect(
      Buffer.from(reference.bytes).equals(Buffer.from(NEW_REFERENCE_BYTES)),
      "The new skill's reference file must read back byte for byte as it was written into its folder.",
    ).toBe(true);

    expect(
      repositoryNewFolderExisted,
      "The new skill must exist only in the scratch root.",
    ).toBe(false);
    expect(
      bytesOfEveryFileUnder(REPOSITORY_SKILLS),
      "Building against a scratch root must leave the repository's skills/ as it was.",
    ).toEqual(repositoryBefore);
    expect(
      filesUnder(skillsRoot).filter((path) =>
        path.startsWith(`${NEW_SKILL}/${EVALS_FOLDER}/`),
      ),
      "The scratch copy of the new skill keeps its evals file; only the served skill leaves it out.",
    ).not.toEqual([]);
    for (const summary of listed) {
      const served = (await assistant.get(summary.uri)).skill;
      const leaked = (
        served.resources as readonly { readonly uri: string }[]
      ).filter((entry) => entry.uri.includes(`/${EVALS_FOLDER}/`));
      expect(
        leaked,
        `Skill ${summary.frontmatter.name} serves evals files. Nothing under ${EVALS_FOLDER}/ is served.`,
      ).toEqual([]);
    }
  });
});
