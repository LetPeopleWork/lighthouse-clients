import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, sep } from "node:path";
import { createMcpCoreRuntime } from "@letpeoplework/lighthouse-mcp-core";
import { afterEach, describe, expect, it } from "vitest";

type ClientModule = typeof import("@modelcontextprotocol/client");
type StdioModule = typeof import("@modelcontextprotocol/client/stdio");
type SkillsModule = typeof import("@modelcontextprotocol/client/ext/skills");
type Skill = import("@modelcontextprotocol/client/ext/skills").Skill;

const BUNDLE_RUNTIME = new URL("../dist/mcpb-runtime.cjs", import.meta.url)
  .pathname;
const MANIFEST = new URL("../mcpb/manifest.json", import.meta.url).pathname;
const SKILLS_ROOT = new URL("../../../skills/", import.meta.url).pathname;
const EVALS_FOLDER = "evals";
const SKILL_FILE = "SKILL.md";
const SKILLS_EXTENSION = "io.modelcontextprotocol/skills";
const METHOD_NOT_FOUND = -32601;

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
    vendor: "mcpb-skills-built-test",
    validate: (value: unknown) => ({ value }),
  },
} as const;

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

const open: { close: () => Promise<void> }[] = [];

afterEach(async () => {
  for (const client of open.splice(0)) {
    await client.close();
  }
});

/** An assistant that starts the bundle's runtime the way the MCPB launcher does: node on the .cjs, over a real pipe. */
const anAssistantOnTheBundleWhoseSkillsSettingIs = async (
  setting: string | undefined,
) => {
  expect(
    existsSync(BUNDLE_RUNTIME),
    `${BUNDLE_RUNTIME} does not exist. Run pnpm build before the built tests.`,
  ).toBe(true);
  const sdk = await loadTheAssistantSide();
  const env: Record<string, string> = {
    LIGHTHOUSE_URL: "http://127.0.0.1:5000",
  };
  if (setting !== undefined) {
    env.LIGHTHOUSE_SKILLS_ENABLED = setting;
  }
  const client = new sdk.client.Client({
    name: "mcpb-skills-built",
    version: "0.0.0",
  });
  await client.connect(
    new sdk.stdio.StdioClientTransport({
      command: process.execPath,
      args: [BUNDLE_RUNTIME],
      env,
      stderr: "ignore",
    }),
  );
  open.push(client);
  return { client, skills: new sdk.skills.SkillsClient(client) };
};

const baseOf = (skill: Skill): string =>
  skill.uri.slice(0, skill.uri.length - SKILL_FILE.length);

const theToolsOfTheSharedTable = () =>
  createMcpCoreRuntime({
    createClient: () => {
      throw new Error("listing tools reads no Lighthouse");
    },
  })
    .listTools()
    .map((tool) => ({ name: tool.name, description: tool.description }))
    .sort((left, right) => left.name.localeCompare(right.name));

describe("the built MCPB bundle", () => {
  it("serves every Lighthouse skill with all its files, byte for byte, and none of its evals", async () => {
    const folders = theSkillFoldersInTheRepository();
    const assistant =
      await anAssistantOnTheBundleWhoseSkillsSettingIs(undefined);

    const { skills: listed } = await assistant.skills.list();

    expect(
      listed.map((skill) => skill.frontmatter.name).sort(),
      "The bundle must serve one skill per folder under skills/. " +
        "Build the bundle runtime with the skills plugin, as the npm package is built.",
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
    const assistant =
      await anAssistantOnTheBundleWhoseSkillsSettingIs(undefined);

    const { tools } = await assistant.client.listTools();

    expect(
      tools
        .map((tool) => ({ name: tool.name, description: tool.description }))
        .sort((left, right) => left.name.localeCompare(right.name)),
      "The bundle must keep the names and descriptions the shared tool table gives the tools.",
    ).toEqual(theToolsOfTheSharedTable());
  });

  it("announces no skills and lists none, yet keeps every tool, when the bundle is started with skills off", async () => {
    const assistant = await anAssistantOnTheBundleWhoseSkillsSettingIs("false");

    const refusal = await assistant.client
      .request({ method: "skills/list", params: {} }, anyResult)
      .then(
        () => undefined,
        (error: unknown) => (error as { readonly code?: number }).code,
      );

    const announced = Object.keys(
      (
        assistant.client.getServerCapabilities() as
          | { readonly extensions?: Readonly<Record<string, unknown>> }
          | undefined
      )?.extensions ?? {},
    );
    expect(
      announced,
      `With LIGHTHOUSE_SKILLS_ENABLED=false the bundle must not announce ${SKILLS_EXTENSION}.`,
    ).not.toContain(SKILLS_EXTENSION);
    expect(
      refusal,
      "With skills off, a raw skills/list request must be refused as method not found.",
    ).toBe(METHOD_NOT_FOUND);
    expect(
      (await assistant.client.listTools()).tools
        .map((tool) => ({ name: tool.name, description: tool.description }))
        .sort((left, right) => left.name.localeCompare(right.name)),
      "Switching skills off must leave every tool as it is.",
    ).toEqual(theToolsOfTheSharedTable());
  });

  it("lets a user of an MCPB host switch the skills off with a yes-or-no setting that is on by default", () => {
    const manifest = JSON.parse(readFileSync(MANIFEST, "utf8")) as {
      readonly user_config?: Record<
        string,
        { readonly type?: string; readonly default?: unknown }
      >;
      readonly server?: {
        readonly mcp_config?: { readonly env?: Record<string, string> };
      };
    };

    const setting = manifest.user_config?.skills_enabled;
    const forwarded =
      manifest.server?.mcp_config?.env?.LIGHTHOUSE_SKILLS_ENABLED;

    expect(
      { type: setting?.type, default: setting?.default },
      "The manifest must offer skills_enabled as a boolean that defaults to true.",
    ).toEqual({ type: "boolean", default: true });
    expect(
      forwarded,
      "An MCPB host passes only the environment its manifest names, so the manifest must forward skills_enabled as LIGHTHOUSE_SKILLS_ENABLED.",
      // biome-ignore lint/suspicious/noTemplateCurlyInString: the MCPB manifest placeholder is literal text, not a template.
    ).toBe("${user_config.skills_enabled}");
  });
});
