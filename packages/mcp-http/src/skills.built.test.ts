import { type ChildProcess, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, sep } from "node:path";
import { createMcpCoreRuntime } from "@letpeoplework/lighthouse-mcp-core";
import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { SkillsClient } from "@modelcontextprotocol/client/ext/skills";
import { afterEach, describe, expect, it } from "vitest";

type Skill = Awaited<ReturnType<SkillsClient["list"]>>["skills"][number];

const BUILT_BIN = new URL("../dist/bin.js", import.meta.url).pathname;
const SKILLS_ROOT = new URL("../../../skills/", import.meta.url).pathname;
const RUNNING_SERVER_URL = process.env.LIGHTHOUSE_MCP_HTTP_URL;
const EVALS_FOLDER = "evals";
const SKILL_FILE = "SKILL.md";
const SKILLS_EXTENSION = "io.modelcontextprotocol/skills";
const METHOD_NOT_FOUND = -32601;
const BANNER = /running at (http:\/\/\S+)/;
const START_TIMEOUT_MS = 15_000;

const filesUnder = (folder: string): string[] =>
  readdirSync(folder, { recursive: true, encoding: "utf8" })
    .filter((entry) => statSync(join(folder, entry)).isFile())
    .map((entry) => entry.split(sep).join("/"));

/** Every skill folder in the repository with the files an assistant should get: all but the evals. */
const theSkillFoldersInTheRepository = () =>
  readdirSync(SKILLS_ROOT, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => ({
      name: entry.name,
      files: filesUnder(join(SKILLS_ROOT, entry.name))
        .filter((path) => !path.startsWith(`${EVALS_FOLDER}/`))
        .sort(),
    }))
    .sort((left, right) => left.name.localeCompare(right.name));

const sha256Of = (bytes: Uint8Array): string =>
  `sha256:${createHash("sha256").update(bytes).digest("hex")}`;

const anyResult = {
  "~standard": {
    version: 1,
    vendor: "http-skills-built-test",
    validate: (value: unknown) => ({ value }),
  },
} as const;

const open: { close: () => Promise<void> }[] = [];
const running: ChildProcess[] = [];

afterEach(async () => {
  for (const client of open.splice(0)) {
    await client.close();
  }
  for (const child of running.splice(0)) {
    child.kill();
  }
});

/** The built server started with node, as an operator runs the npm package; resolves with the address it announces. */
const theBuiltServerStartedWithSkillsSetting = (
  setting: string | undefined,
): Promise<string> => {
  expect(
    existsSync(BUILT_BIN),
    `${BUILT_BIN} does not exist. Run pnpm build before the built tests.`,
  ).toBe(true);
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    LIGHTHOUSE_URL: "http://127.0.0.1:5000",
    HOST: "127.0.0.1",
    PORT: "0",
  };
  delete env.LIGHTHOUSE_SKILLS_ENABLED;
  if (setting !== undefined) {
    env.LIGHTHOUSE_SKILLS_ENABLED = setting;
  }
  const child = spawn(process.execPath, [BUILT_BIN], {
    env,
    stdio: ["ignore", "pipe", "ignore"],
  });
  running.push(child);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error("The built server announced no address.")),
      START_TIMEOUT_MS,
    );
    let seen = "";
    child.stdout?.on("data", (chunk) => {
      seen += String(chunk);
      const address = BANNER.exec(seen)?.[1];
      if (address !== undefined) {
        clearTimeout(timer);
        resolve(address);
      }
    });
    child.once("exit", () => reject(new Error("The built server exited.")));
  });
};

/** The address to test: the container an operator started, when LIGHTHOUSE_MCP_HTTP_URL names it, else the built bin. */
const theBuiltServerAddress = (): Promise<string> =>
  RUNNING_SERVER_URL === undefined
    ? theBuiltServerStartedWithSkillsSetting(undefined)
    : Promise.resolve(RUNNING_SERVER_URL);

const anAssistantAt = async (address: string) => {
  const client = new Client({ name: "http-skills-built", version: "0.0.0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`${address}/mcp`)),
  );
  open.push(client);
  return { client, skills: new SkillsClient(client) };
};

const baseOf = (skill: Skill): string =>
  skill.uri.slice(0, skill.uri.length - SKILL_FILE.length);

const extensionsAnnouncedTo = (client: Client): readonly string[] =>
  Object.keys(
    (
      client.getServerCapabilities() as
        | { readonly extensions?: Readonly<Record<string, unknown>> }
        | undefined
    )?.extensions ?? {},
  );

const namesAndDescriptionsOf = (
  tools: readonly { name: string; description?: string }[],
) =>
  tools
    .map((tool) => ({ name: tool.name, description: tool.description }))
    .sort((left, right) => left.name.localeCompare(right.name));

describe("the built MCP server over Streamable HTTP", () => {
  it("serves every Lighthouse skill with all its files, byte for byte, and none of its evals", async () => {
    const folders = theSkillFoldersInTheRepository();
    const assistant = await anAssistantAt(await theBuiltServerAddress());

    const { skills: listed } = await assistant.skills.list();

    expect(
      listed.map((skill) => skill.frontmatter.name).sort(),
      "The built server must serve one skill per folder under skills/. " +
        "The skills reach the npm package and the container image through the bundler plugin; the Dockerfile must build the package that holds them.",
    ).toEqual(folders.map((folder) => folder.name));
    for (const folder of folders) {
      const listedSkill = listed.find(
        (skill) => skill.frontmatter.name === folder.name,
      ) as Skill;
      const { skill } = await assistant.skills.get(listedSkill.uri);
      const entries = skill.resources as Exclude<Skill["resources"], "dynamic">;
      expect(
        entries.map((entry) => entry.uri.slice(baseOf(skill).length)).sort(),
        `Skill ${folder.name} must serve every file of its folder and none from ${EVALS_FOLDER}/.`,
      ).toEqual(folder.files);
      for (const entry of entries) {
        const path = entry.uri.slice(baseOf(skill).length);
        const expected = new Uint8Array(
          readFileSync(join(SKILLS_ROOT, folder.name, path)),
        );
        expect(entry.digest, `The digest of ${folder.name}/${path}.`).toBe(
          sha256Of(expected),
        );
        const file = await assistant.skills.read(skill, path);
        expect(
          Buffer.from(file.bytes).equals(Buffer.from(expected)),
          `The bytes served for ${folder.name}/${path} differ from the repository's.`,
        ).toBe(true);
      }
    }
  });

  it("still offers the assistant every Lighthouse tool, as it did before", async () => {
    const assistant = await anAssistantAt(await theBuiltServerAddress());

    const { tools } = await assistant.client.listTools();

    expect(
      namesAndDescriptionsOf(tools),
      "The built server must keep the names and descriptions the shared tool table gives the tools.",
    ).toEqual(
      namesAndDescriptionsOf(
        createMcpCoreRuntime({
          createClient: () => {
            throw new Error("listing tools reads no Lighthouse");
          },
        }).listTools(),
      ),
    );
  });

  it("announces no skills and lists none, yet keeps every tool, when the built server is started with skills off", async () => {
    const assistant = await anAssistantAt(
      await theBuiltServerStartedWithSkillsSetting("false"),
    );

    const refusal = await assistant.client
      .request({ method: "skills/list", params: {} }, anyResult)
      .then(
        () => undefined,
        (error: unknown) => (error as { readonly code?: number }).code,
      );

    expect(
      extensionsAnnouncedTo(assistant.client),
      `With LIGHTHOUSE_SKILLS_ENABLED=false the built server must not announce ${SKILLS_EXTENSION}.`,
    ).not.toContain(SKILLS_EXTENSION);
    expect(
      refusal,
      "With skills off, a raw skills/list request must be refused as method not found. Read LIGHTHOUSE_SKILLS_ENABLED in the server's start and attach the skills only when it allows.",
    ).toBe(METHOD_NOT_FOUND);
    expect(
      namesAndDescriptionsOf((await assistant.client.listTools()).tools),
      "Switching skills off must leave every tool as it is.",
    ).toEqual(
      namesAndDescriptionsOf(
        createMcpCoreRuntime({
          createClient: () => {
            throw new Error("listing tools reads no Lighthouse");
          },
        }).listTools(),
      ),
    );
  });
});
