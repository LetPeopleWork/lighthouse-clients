import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, sep } from "node:path";
import { createMcpCoreRuntime } from "@letpeoplework/lighthouse-mcp-core";
import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { SkillsClient } from "@modelcontextprotocol/client/ext/skills";
import { afterEach, describe, expect, it } from "vitest";
import { type McpHttpServerHandle, runMcpHttpRuntime } from "./bin";

type Skill = Awaited<ReturnType<SkillsClient["list"]>>["skills"][number];

const SKILLS_ROOT = new URL("../../../skills/", import.meta.url).pathname;
const EVALS_FOLDER = "evals";
const SKILL_FILE = "SKILL.md";
const SKILLS_EXTENSION = "io.modelcontextprotocol/skills";
const METHOD_NOT_FOUND = -32601;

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

const sha256Of = (bytes: Uint8Array): string =>
  `sha256:${createHash("sha256").update(bytes).digest("hex")}`;

// The assistant's skills helper sends no request when the extension is not announced, so the refusal is
// read from a raw request whose result is accepted as it comes.
const anyResult = {
  "~standard": {
    version: 1,
    vendor: "http-skills-test",
    validate: (value: unknown) => ({ value }),
  },
} as const;

type Assistant = {
  readonly client: Client;
  readonly skills: SkillsClient;
  readonly stderr: readonly string[];
};

const started: { server: McpHttpServerHandle; assistant: Assistant }[] = [];

afterEach(async () => {
  for (const { server, assistant } of started.splice(0)) {
    await assistant.client.close();
    await server.close();
  }
});

/** An assistant connected over Streamable HTTP to the shared server, started the way an operator starts it. */
const anAssistantOnTheSharedServerWhoseSkillsSettingIs = async (
  setting: string | undefined,
): Promise<Assistant> => {
  const env: NodeJS.ProcessEnv = {
    LIGHTHOUSE_URL: "http://127.0.0.1:5000",
    HOST: "127.0.0.1",
    PORT: "0",
  };
  if (setting !== undefined) {
    env.LIGHTHOUSE_SKILLS_ENABLED = setting;
  }
  const stderr: string[] = [];
  let server: McpHttpServerHandle | undefined;
  const code = await runMcpHttpRuntime(
    env,
    () => undefined,
    (message) => stderr.push(message),
    (handle) => {
      server = handle;
    },
  );
  expect(code, "The shared server did not start.").toBe(0);
  const client = new Client({ name: "http-skills-test", version: "0.0.0" });
  await client.connect(
    new StreamableHTTPClientTransport(
      new URL(`${(server as McpHttpServerHandle).url}/mcp`),
    ),
  );
  const assistant = { client, skills: new SkillsClient(client), stderr };
  started.push({ server: server as McpHttpServerHandle, assistant });
  return assistant;
};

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

const theAnnouncedExtensions = (assistant: Assistant): readonly string[] => {
  const capabilities = assistant.client.getServerCapabilities() as
    | { readonly extensions?: Readonly<Record<string, unknown>> }
    | undefined;
  return Object.keys(capabilities?.extensions ?? {});
};

const sortedByName = <T extends { readonly name: string }>(tools: T[]): T[] =>
  tools.sort((left, right) => left.name.localeCompare(right.name));

const theToolsListed = async (assistant: Assistant) =>
  sortedByName(
    (await assistant.client.listTools()).tools.map((tool) => ({
      name: tool.name,
      description: tool.description,
    })),
  );

const theToolsOfTheSharedTable = () =>
  sortedByName(
    createMcpCoreRuntime({
      createClient: () => {
        throw new Error("listing tools reads no Lighthouse");
      },
    })
      .listTools()
      .map((tool) => ({ name: tool.name, description: tool.description })),
  );

const thenTheToolsAreUnchanged = async (assistant: Assistant) => {
  expect(
    await theToolsListed(assistant),
    "The tools must keep the names and descriptions of the shared tool table, whatever the skills setting says.",
  ).toEqual(theToolsOfTheSharedTable());
};

const thenTheServedSkillsAreTheRepositoryFolders = async (
  assistant: Assistant,
  folders: readonly SkillFolder[],
) => {
  expect(
    theAnnouncedExtensions(assistant),
    `The server must announce ${SKILLS_EXTENSION} when skills are on.`,
  ).toContain(SKILLS_EXTENSION);
  const { skills: listed } = await assistant.skills.list();
  expect(
    listed.map((skill) => skill.frontmatter.name).sort(),
    "The skills an assistant lists must be exactly the skill folders under skills/. " +
      "Attach the skills to every request's server in startMcpHttpServer.",
  ).toEqual(folders.map((folder) => folder.name));
  return listed;
};

const thenEachSkillServesItsFolderWithoutTheEvals = async (
  assistant: Assistant,
  listed: readonly Skill[],
  folders: readonly SkillFolder[],
) => {
  for (const folder of folders) {
    const listedSkill = listed.find(
      (skill) => skill.frontmatter.name === folder.name,
    ) as Skill;
    const { skill } = await assistant.skills.get(listedSkill.uri);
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
        `The digest of ${folder.name}/${path} must be the sha256 of its bytes in the repository.`,
      ).toBe(sha256Of(expected));
      const file = await assistant.skills.read(skill, path);
      expect(
        Buffer.from(file.bytes).equals(Buffer.from(expected)),
        `The bytes served for ${folder.name}/${path} differ from the repository's. Serve each file byte for byte.`,
      ).toBe(true);
    }
  }
};

const theRefusalOfASkillsListRequest = async (
  assistant: Assistant,
): Promise<number | undefined> =>
  assistant.client
    .request({ method: "skills/list", params: {} }, anyResult)
    .then(
      () => undefined,
      (error: unknown) => (error as { readonly code?: number }).code,
    );

const thenNoSkillsAreServed = async (assistant: Assistant) => {
  expect(
    theAnnouncedExtensions(assistant),
    `With skills off the server must not announce ${SKILLS_EXTENSION}.`,
  ).not.toContain(SKILLS_EXTENSION);
  expect(
    await theRefusalOfASkillsListRequest(assistant),
    "With skills off, a raw skills/list request must be refused as method not found; the server answered it or failed another way.",
  ).toBe(METHOD_NOT_FOUND);
};

const thenOneWarningNamesTheValueAndTheAcceptedOnes = (
  assistant: Assistant,
  value: string,
) => {
  expect(
    assistant.stderr.filter((line) =>
      [value, "true", "false"].every((part) => line.includes(part)),
    ),
    `The server must write one warning to stderr that names ${value} and the accepted values true and false.`,
  ).toHaveLength(1);
};

describe("the shared MCP server over Streamable HTTP", () => {
  it("gives an assistant every Lighthouse skill with all its files, byte for byte, and none of its evals", async () => {
    const folders = theSkillFoldersInTheRepository();
    const assistant =
      await anAssistantOnTheSharedServerWhoseSkillsSettingIs(undefined);

    const listed = await thenTheServedSkillsAreTheRepositoryFolders(
      assistant,
      folders,
    );

    await thenEachSkillServesItsFolderWithoutTheEvals(
      assistant,
      listed,
      folders,
    );
  });

  it("refuses to serve a skill's evals file as not found", async () => {
    const assistant =
      await anAssistantOnTheSharedServerWhoseSkillsSettingIs(undefined);
    const listed = await thenTheServedSkillsAreTheRepositoryFolders(
      assistant,
      theSkillFoldersInTheRepository(),
    );
    const lighthouse = listed.find(
      (skill) => skill.frontmatter.name === "lighthouse",
    ) as Skill;
    const uri = `${baseOf(lighthouse)}${EVALS_FOLDER}/cases.json`;

    const refusal = await assistant.client.readResource({ uri }).then(
      () => undefined,
      (error: unknown) =>
        error as {
          readonly code?: number;
          readonly data?: { readonly uri?: string };
        },
    );

    expect(
      [-32602, -32002].includes(refusal?.code ?? 0) &&
        refusal?.data?.uri === uri,
      `Reading ${uri} must fail as resource not found for that URI; nothing under ${EVALS_FOLDER}/ is served.`,
    ).toBe(true);
  });

  it("serves the skills to a second assistant and a second request on the same server, not only the first", async () => {
    const folders = theSkillFoldersInTheRepository();
    const first =
      await anAssistantOnTheSharedServerWhoseSkillsSettingIs(undefined);
    await thenTheServedSkillsAreTheRepositoryFolders(first, folders);

    const { skills: again } = await first.skills.list();

    expect(
      again.map((skill) => skill.frontmatter.name).sort(),
      "Every request gets its own server, so every request must list the same skills.",
    ).toEqual(folders.map((folder) => folder.name));
  });

  it("still offers the assistant every Lighthouse tool, as it did before", async () => {
    const assistant =
      await anAssistantOnTheSharedServerWhoseSkillsSettingIs(undefined);

    await thenTheToolsAreUnchanged(assistant);
  });

  it.each(["false", " False "])(
    "announces no skills and lists none, yet keeps every tool, when the skills setting is %j",
    async (setting) => {
      const assistant =
        await anAssistantOnTheSharedServerWhoseSkillsSettingIs(setting);

      await thenNoSkillsAreServed(assistant);
      await thenTheToolsAreUnchanged(assistant);
    },
  );

  it.each(["", "true", "TRUE"])(
    "serves the skills and the tools, and says nothing on stderr, when the skills setting is %j",
    async (setting) => {
      const assistant =
        await anAssistantOnTheSharedServerWhoseSkillsSettingIs(setting);

      await thenTheServedSkillsAreTheRepositoryFolders(
        assistant,
        theSkillFoldersInTheRepository(),
      );
      await thenTheToolsAreUnchanged(assistant);
      expect(
        assistant.stderr,
        "An accepted skills setting must not produce a warning.",
      ).toEqual([]);
    },
  );

  it.each(["maybe", "0", "off"])(
    "keeps the skills on and warns on stderr which values are accepted when the skills setting is %j",
    async (setting) => {
      const assistant =
        await anAssistantOnTheSharedServerWhoseSkillsSettingIs(setting);

      await thenTheServedSkillsAreTheRepositoryFolders(
        assistant,
        theSkillFoldersInTheRepository(),
      );
      await thenTheToolsAreUnchanged(assistant);
      thenOneWarningNamesTheValueAndTheAcceptedOnes(assistant, setting);
    },
  );
});
