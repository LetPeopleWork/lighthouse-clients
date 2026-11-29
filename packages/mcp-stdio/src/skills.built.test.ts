import { existsSync, readdirSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";

type ClientModule = typeof import("@modelcontextprotocol/client");
type StdioModule = typeof import("@modelcontextprotocol/client/stdio");
type SkillsModule = typeof import("@modelcontextprotocol/client/ext/skills");

const BUILT_BIN = new URL("../dist/bin.js", import.meta.url).pathname;
const SKILLS_ROOT = new URL("../../../skills/", import.meta.url).pathname;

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

/** An assistant that starts the built stdio server the way a host does: node on dist/bin.js, over a real pipe. */
const anAssistantOnTheBuiltServer = async () => {
  expect(
    existsSync(BUILT_BIN),
    `${BUILT_BIN} does not exist. Run pnpm build before the built tests.`,
  ).toBe(true);
  const sdk = await loadTheAssistantSide();
  const client = new sdk.client.Client({
    name: "skills-built-test",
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
  open.push(client);
  return new sdk.skills.SkillsClient(client);
};

describe("the built stdio server", () => {
  it("serves the Lighthouse skills that are built into it", async () => {
    const folders = readdirSync(SKILLS_ROOT, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
    const skills = await anAssistantOnTheBuiltServer();

    const { skills: listed } = await skills.list();

    expect(
      listed.map((skill) => skill.frontmatter.name).sort(),
      "The built server must serve one skill per folder under skills/. " +
        "The skills reach dist only through the bundler plugin; register it in mcp-core's tsdown config.",
    ).toEqual(folders);
  });
});
