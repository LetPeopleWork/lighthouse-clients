import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, sep } from "node:path";
import { createMcpCoreRuntime } from "@letpeoplework/lighthouse-mcp-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runMcpStdioRuntime } from "./runtime";

type ClientModule = typeof import("@modelcontextprotocol/client");
type SkillsModule = typeof import("@modelcontextprotocol/client/ext/skills");
type Skill = import("@modelcontextprotocol/client/ext/skills").Skill;

const wire = vi.hoisted(() => ({ clientSide: undefined as unknown }));

// The runtime serves the process's own stdin and stdout; the test hands the stdio entry one end of an in-memory pair.
vi.mock("@modelcontextprotocol/server/stdio", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@modelcontextprotocol/server/stdio")>();
  const { InMemoryTransport } = await import("@modelcontextprotocol/server");
  return {
    ...actual,
    serveStdio: (
      factory: Parameters<typeof actual.serveStdio>[0],
      options?: Parameters<typeof actual.serveStdio>[1],
    ) => {
      const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
      wire.clientSide = clientSide;
      return actual.serveStdio(factory, { ...options, transport: serverSide });
    },
  };
});

const SKILLS_ROOT = new URL("../../../skills/", import.meta.url).pathname;
const EVALS_FOLDER = "evals";
const SKILL_FILE = "SKILL.md";

type SkillFolder = { readonly name: string; readonly files: readonly string[] };

const filesUnder = (folder: string): string[] =>
  readdirSync(folder, { recursive: true, encoding: "utf8" })
    .filter((entry) => statSync(join(folder, entry)).isFile())
    .map((entry) => entry.split(sep).join("/"));

/** The skill folders in the repository, as an assistant should get them: every file but the evals. */
const theSkillFoldersInTheRepository = (): readonly SkillFolder[] =>
  readdirSync(SKILLS_ROOT, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => ({
      name: entry.name,
      files: filesUnder(join(SKILLS_ROOT, entry.name))
        .filter((path) => !path.startsWith(`${EVALS_FOLDER}/`))
        .sort(),
    }))
    .sort((left, right) => left.name.localeCompare(right.name));

const repositoryBytesOf = (skill: string, path: string): Uint8Array =>
  new Uint8Array(readFileSync(join(SKILLS_ROOT, skill, path)));

const loadTheAssistantSide = async (): Promise<{
  readonly client: ClientModule;
  readonly skills: SkillsModule;
}> => {
  try {
    return {
      client: await import("@modelcontextprotocol/client"),
      skills: await import("@modelcontextprotocol/client/ext/skills"),
    };
  } catch (error) {
    return expect.fail(
      `The assistant's MCP client of SDK v2 could not be loaded (${String(error)}). ` +
        "The servers are to speak SDK v2, and an assistant reads skills with that client. " +
        "Move mcp-core, mcp-stdio and mcp-http to SDK v2, with @modelcontextprotocol/client as a test dependency.",
    );
  }
};

type Assistant = {
  readonly client: InstanceType<ClientModule["Client"]>;
  readonly skills: InstanceType<SkillsModule["SkillsClient"]>;
};

const connected: Assistant[] = [];

/** An assistant connected to the local Lighthouse MCP server over its stdio entry. */
const anAssistantConnectedToTheLocalServer = async (): Promise<Assistant> => {
  const sdk = await loadTheAssistantSide();
  wire.clientSide = undefined;
  expect(
    await runMcpStdioRuntime({ LIGHTHOUSE_URL: "http://127.0.0.1:5000" }),
    "The local server did not start; it must start for a reachable LIGHTHOUSE_URL.",
  ).toBe(0);
  expect(
    wire.clientSide,
    "The local server opened no connection through the SDK v2 stdio entry. " +
      "An assistant reaches it only there; serve the server factory with serveStdio.",
  ).toBeDefined();
  const client = new sdk.client.Client({
    name: "skills-test",
    version: "0.0.0",
  });
  await client.connect(wire.clientSide as Parameters<typeof client.connect>[0]);
  const assistant = {
    client,
    skills: new sdk.skills.SkillsClient(client),
  };
  connected.push(assistant);
  return assistant;
};

const theListedSkills = async (assistant: Assistant): Promise<Skill[]> =>
  (await assistant.skills.list()).skills;

const baseOf = (skill: Skill): string =>
  skill.uri.slice(0, skill.uri.length - SKILL_FILE.length);

const servedPathsOf = (skill: Skill): string[] => {
  const resources = skill.resources;
  expect(
    Array.isArray(resources),
    `Skill ${skill.frontmatter.name} lists no files. Its files are built in, so the server lists every one.`,
  ).toBe(true);
  return (resources as Exclude<typeof resources, "dynamic">)
    .map((entry) => entry.uri.slice(baseOf(skill).length))
    .sort();
};

const sha256Of = (bytes: Uint8Array): string =>
  `sha256:${createHash("sha256").update(bytes).digest("hex")}`;

const thenTheServedSkillsAreTheRepositoryFolders = (
  listed: readonly Skill[],
  folders: readonly SkillFolder[],
) => {
  expect(
    listed.map((skill) => skill.frontmatter.name).sort(),
    "The skills an assistant lists must be exactly the skill folders under skills/. " +
      "Serve every folder through the MCP Skills extension.",
  ).toEqual(folders.map((folder) => folder.name));
};

const thenEachSkillServesItsFolderWithoutTheEvals = async (
  assistant: Assistant,
  listed: readonly Skill[],
  folders: readonly SkillFolder[],
) => {
  for (const folder of folders) {
    const listedSkill = listed.find(
      (skill) => skill.frontmatter.name === folder.name,
    );
    expect(listedSkill, `Skill ${folder.name} is not listed.`).toBeDefined();
    const { skill } = await assistant.skills.get((listedSkill as Skill).uri);
    expect(
      servedPathsOf(skill),
      `Skill ${folder.name} must serve every file of its folder and none from ${EVALS_FOLDER}/.`,
    ).toEqual(folder.files);
    for (const entry of skill.resources as Exclude<
      Skill["resources"],
      "dynamic"
    >) {
      const path = entry.uri.slice(baseOf(skill).length);
      const expected = repositoryBytesOf(folder.name, path);
      expect(
        entry.digest,
        `The digest of ${folder.name}/${path} must be the sha256 of its bytes in the repository, so an unchanged file keeps its digest.`,
      ).toBe(sha256Of(expected));
      const file = await assistant.skills.read(skill, path);
      expect(
        Buffer.from(file.bytes).equals(Buffer.from(expected)),
        `The bytes served for ${folder.name}/${path} differ from the repository's. Serve each file byte for byte.`,
      ).toBe(true);
    }
  }
};

const theReadOf = async (
  assistant: Assistant,
  uri: string,
): Promise<unknown> => {
  try {
    await assistant.client.readResource({ uri });
  } catch (error) {
    return error;
  }
  return expect.fail(
    `Reading ${uri} returned content. Nothing under ${EVALS_FOLDER}/ is served; the read must be refused as not found.`,
  );
};

const thenTheReadIsRefusedAsNotFound = (refusal: unknown, uri: string) => {
  const { code, data } = refusal as {
    readonly code?: number;
    readonly data?: { readonly uri?: string };
  };
  expect(
    [-32602, -32002].includes(code ?? 0) && data?.uri === uri,
    `Reading ${uri} must fail as resource not found for that URI; it failed with ${String(refusal)}.`,
  ).toBe(true);
};

describe("the local MCP server's skills", () => {
  const signalListeners = {
    SIGINT: process.listeners("SIGINT"),
    SIGTERM: process.listeners("SIGTERM"),
  };

  afterEach(async () => {
    for (const assistant of connected.splice(0)) {
      await assistant.client.close();
    }
    for (const signal of ["SIGINT", "SIGTERM"] as const) {
      for (const listener of process.listeners(signal)) {
        if (!signalListeners[signal].includes(listener)) {
          process.off(signal, listener);
        }
      }
    }
  });

  it("gives an assistant every Lighthouse skill with all its files, byte for byte, and none of its evals", async () => {
    const folders = theSkillFoldersInTheRepository();
    const assistant = await anAssistantConnectedToTheLocalServer();

    const listed = await theListedSkills(assistant);

    thenTheServedSkillsAreTheRepositoryFolders(listed, folders);
    await thenEachSkillServesItsFolderWithoutTheEvals(
      assistant,
      listed,
      folders,
    );
  });

  it("refuses to serve a skill's evals file as not found", async () => {
    const evalsFile = join(
      SKILLS_ROOT,
      "lighthouse",
      EVALS_FOLDER,
      "cases.json",
    );
    expect(
      statSync(evalsFile).isFile(),
      "The lighthouse skill has an evals/cases.json in the repository.",
    ).toBe(true);
    const assistant = await anAssistantConnectedToTheLocalServer();
    const [lighthouse] = (await theListedSkills(assistant)).filter(
      (skill) => skill.frontmatter.name === "lighthouse",
    );
    expect(lighthouse, "The lighthouse skill is not listed.").toBeDefined();
    const uri = `${baseOf(lighthouse as Skill)}${EVALS_FOLDER}/cases.json`;

    const refusal = await theReadOf(assistant, uri);

    thenTheReadIsRefusedAsNotFound(refusal, uri);
  });

  it("still offers the assistant every Lighthouse tool, as it did before", async () => {
    const assistant = await anAssistantConnectedToTheLocalServer();

    const { tools } = await assistant.client.listTools();

    expect(
      tools
        .map((tool) => ({ name: tool.name, description: tool.description }))
        .sort((left, right) => left.name.localeCompare(right.name)),
      "The tools an assistant lists must keep the names and descriptions the shared tool table gives them.",
    ).toEqual(
      createMcpCoreRuntime({
        createClient: () => {
          throw new Error("listing tools reads no Lighthouse");
        },
      })
        .listTools()
        .map((tool) => ({ name: tool.name, description: tool.description }))
        .sort((left, right) => left.name.localeCompare(right.name)),
    );
  });
});
