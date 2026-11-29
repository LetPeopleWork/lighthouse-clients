import { createMcpCoreRuntime } from "@letpeoplework/lighthouse-mcp-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runMcpStdioRuntime } from "./runtime";

type ClientModule = typeof import("@modelcontextprotocol/client");
type SkillsModule = typeof import("@modelcontextprotocol/client/ext/skills");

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

const SKILLS_EXTENSION = "io.modelcontextprotocol/skills";
const METHOD_NOT_FOUND = -32601;

// The assistant's skills helper sends no request when the extension is not announced, so the refusal is
// read from a raw request whose result is accepted as it comes.
const anyResult = {
  "~standard": {
    version: 1,
    vendor: "skills-switch-test",
    validate: (value: unknown) => ({ value }),
  },
} as const;

type Assistant = {
  readonly client: InstanceType<ClientModule["Client"]>;
  readonly skills: InstanceType<SkillsModule["SkillsClient"]>;
};

const connected: Assistant[] = [];

/** An assistant connected to the local Lighthouse MCP server started with the given skills setting. */
const anAssistantConnectedWhenTheSkillsSettingIs = async (
  setting: string | undefined,
): Promise<Assistant> => {
  const sdkClient = await import("@modelcontextprotocol/client");
  const sdkSkills = await import("@modelcontextprotocol/client/ext/skills");
  wire.clientSide = undefined;
  const env: NodeJS.ProcessEnv = { LIGHTHOUSE_URL: "http://127.0.0.1:5000" };
  if (setting !== undefined) {
    env.LIGHTHOUSE_SKILLS_ENABLED = setting;
  }
  expect(
    await runMcpStdioRuntime(env),
    "The local server did not start; it must start for a reachable LIGHTHOUSE_URL.",
  ).toBe(0);
  expect(
    wire.clientSide,
    "The local server opened no connection through the stdio entry.",
  ).toBeDefined();
  const client = new sdkClient.Client({ name: "skills-switch", version: "0" });
  await client.connect(wire.clientSide as Parameters<typeof client.connect>[0]);
  const assistant = { client, skills: new sdkSkills.SkillsClient(client) };
  connected.push(assistant);
  return assistant;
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

const thenTheSkillsAreServed = async (assistant: Assistant) => {
  expect(
    theAnnouncedExtensions(assistant),
    `The server must announce ${SKILLS_EXTENSION} when skills are on.`,
  ).toContain(SKILLS_EXTENSION);
  expect(
    (await assistant.skills.list()).skills.map(
      (skill) => skill.frontmatter.name,
    ),
    "The server must list the Lighthouse skill when skills are on.",
  ).toContain("lighthouse");
};

describe("the skills setting of the local MCP server", () => {
  const signalListeners = {
    SIGINT: process.listeners("SIGINT"),
    SIGTERM: process.listeners("SIGTERM"),
  };

  afterEach(async () => {
    vi.restoreAllMocks();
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

  it("serves the skills and the tools when the setting is unset", async () => {
    const assistant =
      await anAssistantConnectedWhenTheSkillsSettingIs(undefined);

    await thenTheSkillsAreServed(assistant);
    await thenTheToolsAreUnchanged(assistant);
  });

  it("announces no skills and lists none, yet keeps every tool, when skills are switched off", async () => {
    const assistant = await anAssistantConnectedWhenTheSkillsSettingIs("false");

    expect(
      theAnnouncedExtensions(assistant),
      `With LIGHTHOUSE_SKILLS_ENABLED=false the server must not announce ${SKILLS_EXTENSION}.`,
    ).not.toContain(SKILLS_EXTENSION);
    const refusal = await assistant.client
      .request({ method: "skills/list", params: {} }, anyResult)
      .then(
        () => undefined,
        (error: unknown) => error as { readonly code?: number },
      );
    expect(
      refusal?.code,
      "With skills off, a raw skills/list request must be refused as method not found; the server answered it or failed another way.",
    ).toBe(METHOD_NOT_FOUND);
    await thenTheToolsAreUnchanged(assistant);
  });

  it("keeps the skills on and says on stderr which values are accepted when the setting is mistyped", async () => {
    const stderr = vi
      .spyOn(process.stderr, "write")
      .mockImplementation(() => true);

    const assistant = await anAssistantConnectedWhenTheSkillsSettingIs("maybe");

    await thenTheSkillsAreServed(assistant);
    await thenTheToolsAreUnchanged(assistant);
    const written = stderr.mock.calls.map(([chunk]) => String(chunk));
    expect(
      written.some((line) =>
        ["maybe", "true", "false"].every((part) => line.includes(part)),
      ),
      "The server must write one warning to stderr that names maybe and the accepted values true and false.",
    ).toBe(true);
  });
});
