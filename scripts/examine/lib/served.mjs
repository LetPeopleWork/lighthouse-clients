// Shared by the examine commands: start a built server over one transport, ask it what it
// serves, and describe the answer as plain text. Plain ESM, no build step.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

export const REPOSITORY = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
);
export const SKILLS_EXTENSION = "io.modelcontextprotocol/skills";
export const DUMMY_LIGHTHOUSE_URL = "http://127.0.0.1:9";
export const SKILLS_SWITCH = "LIGHTHOUSE_SKILLS_ENABLED";

export const sha256 = (bytes) =>
  createHash("sha256").update(bytes).digest("hex");

/** The built entry point of each transport, relative to a repository root. */
export const BUILT_ENTRY = {
  stdio: "packages/mcp-stdio/dist/bin.js",
  mcpb: "packages/mcp-stdio/dist/mcpb-runtime.cjs",
  http: "packages/mcp-http/dist/bin.js",
};

/** Takes `--flag value` pairs and `--help`; returns the positionals and the flags. */
export const parseArguments = (argv, knownFlags) => {
  const positionals = [];
  const flags = {};
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === "--help" || argument === "-h") {
      flags.help = true;
    } else if (argument.startsWith("--")) {
      const name = argument.slice(2);
      if (!knownFlags.includes(name)) {
        throw new Error(
          `Unknown option ${argument}. Known options: ${knownFlags.map((flag) => `--${flag}`).join(", ")}, --help.`,
        );
      }
      const value = argv[index + 1];
      if (value === undefined) {
        throw new Error(`Option ${argument} needs a value.`);
      }
      flags[name] = value;
      index += 1;
    } else {
      positionals.push(argument);
    }
  }
  return { positionals, flags };
};

/** Runs a command's main function; the exit code is non-zero only when the probe itself could not run. */
export const runProbe = (main) => {
  main().then(
    () => process.exit(0),
    (error) => {
      console.error(`The probe could not run: ${error?.message ?? error}`);
      process.exit(2);
    },
  );
};

const waitFor = (child, pattern, label) =>
  new Promise((resolve, reject) => {
    let seen = "";
    const timer = setTimeout(
      () =>
        reject(
          new Error(
            `${label} did not print ${pattern} within 30 s. Output so far:\n${seen}`,
          ),
        ),
      30_000,
    );
    const onData = (chunk) => {
      seen += chunk.toString("utf8");
      const match = pattern.exec(seen);
      if (match) {
        clearTimeout(timer);
        resolve(match);
      }
    };
    child.stdout.on("data", onData);
    child.stderr.on("data", onData);
    child.on("exit", (code) => {
      clearTimeout(timer);
      reject(
        new Error(
          `${label} exited with ${code} before it was ready. Output:\n${seen}`,
        ),
      );
    });
  });

const HTTP_MOUNT = "/mcp";

const withMount = (raw) => {
  const url = new URL(raw);
  if (url.pathname === "/" || url.pathname === "") {
    url.pathname = HTTP_MOUNT;
  }
  return url;
};

/**
 * Starts the built server of one transport and connects a client to it.
 * Returns { client, stderrText(), close() }.
 */
export const startServer = async ({ root, transport, skillsEnabled }) => {
  const serverEnv = { LIGHTHOUSE_URL: DUMMY_LIGHTHOUSE_URL };
  if (skillsEnabled !== undefined) {
    serverEnv[SKILLS_SWITCH] = skillsEnabled;
  }
  const client = new Client({ name: "lighthouse-examine", version: "0.0.0" });
  let stderr = "";
  const cleanups = [];

  if (transport === "stdio" || transport === "mcpb") {
    const entry = join(root, BUILT_ENTRY[transport]);
    if (!existsSync(entry)) {
      throw new Error(`${entry} does not exist. Run pnpm build first.`);
    }
    const stdio = new StdioClientTransport({
      command: process.execPath,
      args: [entry],
      env: serverEnv,
      stderr: "pipe",
    });
    stdio.stderr?.on("data", (chunk) => {
      stderr += chunk.toString("utf8");
    });
    await client.connect(stdio);
    cleanups.push(() => client.close());
  } else if (transport === "http") {
    const entry = join(root, BUILT_ENTRY.http);
    if (!existsSync(entry)) {
      throw new Error(`${entry} does not exist. Run pnpm build first.`);
    }
    const child = spawn(process.execPath, [entry], {
      env: {
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        ...serverEnv,
        PORT: "0",
        HOST: "127.0.0.1",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString("utf8");
    });
    cleanups.push(() => child.kill("SIGTERM"));
    const [, url] = await waitFor(child, /running at (\S+)/, "mcp-http");
    await client.connect(new StreamableHTTPClientTransport(withMount(url)));
    cleanups.push(() => client.close());
  } else if (transport === "container") {
    const url = process.env.LIGHTHOUSE_MCP_HTTP_URL;
    if (!url) {
      throw new Error(
        "No container is running: LIGHTHOUSE_MCP_HTTP_URL is not set. Start the container and set it to its URL, for example http://127.0.0.1:3333.",
      );
    }
    await client.connect(new StreamableHTTPClientTransport(withMount(url)));
    cleanups.push(() => client.close());
    stderr = "(not observable for a container; read it with docker logs)\n";
  } else {
    throw new Error(
      `Unknown transport "${transport}". Use stdio, mcpb, http or container.`,
    );
  }

  return {
    client,
    stderrText: () => stderr,
    close: async () => {
      for (const step of cleanups.reverse()) {
        try {
          await step();
        } catch {
          // a server that is already gone needs no further closing
        }
      }
    },
  };
};

const passthrough = {
  "~standard": {
    version: 1,
    vendor: "examine",
    validate: (value) => ({ value }),
  },
};

const errorText = (error) =>
  `error code ${error?.code ?? "(none)"}: ${error?.message ?? error}`;

/** A raw skills/list, every page, sent whether or not the server announced the extension. */
export const rawSkillsList = async (client) => {
  const skills = [];
  let cursor;
  for (let page = 0; page < 50; page += 1) {
    const result = await client.request(
      {
        method: "skills/list",
        params: cursor === undefined ? {} : { cursor },
      },
      passthrough,
    );
    skills.push(...(result.skills ?? []));
    cursor = result.nextCursor;
    if (cursor === undefined) {
      break;
    }
  }
  return skills;
};

export const readBytes = async (client, uri) => {
  const result = await client.readResource({ uri });
  const content = result.contents[0];
  if (content === undefined) {
    throw new Error(`resources/read returned no contents for ${uri}`);
  }
  return "text" in content
    ? Buffer.from(content.text, "utf8")
    : Buffer.from(content.blob, "base64");
};

/** Prints what a connected server announces, serves and lists. */
export const describeServer = async (client, stderrText) => {
  const capabilities = client.getServerCapabilities() ?? {};
  const declared = capabilities.extensions?.[SKILLS_EXTENSION];
  const version = client.getServerVersion();
  console.log(`server: ${version?.name ?? "?"} ${version?.version ?? "?"}`);
  console.log(
    `capabilities: ${Object.keys(capabilities).sort().join(", ") || "(none)"}`,
  );
  console.log(
    declared === undefined
      ? `announces ${SKILLS_EXTENSION}: no`
      : `announces ${SKILLS_EXTENSION}: yes ${JSON.stringify(declared)}`,
  );

  let skills = [];
  try {
    skills = await rawSkillsList(client);
    console.log(`raw skills/list: answered, ${skills.length} skill(s)`);
  } catch (error) {
    console.log(`raw skills/list: ${errorText(error)}`);
  }

  for (const skill of skills.sort((a, b) =>
    String(a.frontmatter?.name).localeCompare(String(b.frontmatter?.name)),
  )) {
    console.log(
      `skill ${skill.frontmatter?.name ?? "(no name)"}  ${skill.uri}`,
    );
    const entries = Array.isArray(skill.resources) ? skill.resources : [];
    if (!Array.isArray(skill.resources)) {
      console.log(`  resources: ${JSON.stringify(skill.resources)}`);
    }
    for (const entry of [...entries].sort((a, b) =>
      a.uri.localeCompare(b.uri),
    )) {
      const path = entry.uri.startsWith(skill.uri.slice(0, -"SKILL.md".length))
        ? entry.uri.slice(skill.uri.length - "SKILL.md".length)
        : entry.uri;
      try {
        const bytes = await readBytes(client, entry.uri);
        const listed = `${entry.size ?? "?"} bytes ${entry.digest ?? "no digest"}`;
        console.log(
          `  ${path}  ${bytes.length} bytes  sha256:${sha256(bytes)}  (listed: ${listed})`,
        );
      } catch (error) {
        console.log(`  ${path}  read failed: ${errorText(error)}`);
      }
    }
  }

  try {
    const { tools } = await client.listTools();
    console.log(
      `tools (${tools.length}): ${tools
        .map((tool) => tool.name)
        .sort()
        .join(", ")}`,
    );
  } catch (error) {
    console.log(`tools/list: ${errorText(error)}`);
  }

  const text = stderrText().trim();
  console.log(`server stderr: ${text === "" ? "(nothing)" : `\n${text}`}`);
};

export { errorText };
