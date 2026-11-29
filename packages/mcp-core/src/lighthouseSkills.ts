import files from "virtual:lighthouse-skills";
import type { McpServer } from "@modelcontextprotocol/server";
import {
  memorySkillFiles,
  type SkillCatalog,
  SkillsExtension,
} from "@modelcontextprotocol/server/ext/skills";

// The skills change only with the server version and are the same for every caller; an hour bounds how long
// a host keeps an old copy after an upgrade.
const ONE_HOUR_MS = 3_600_000;

let catalog: Promise<SkillCatalog> | undefined;

/** The catalog of the Lighthouse skills built into this server, built once per process. */
export const loadLighthouseSkills = (): Promise<SkillCatalog> => {
  catalog ??= SkillsExtension.load(memorySkillFiles({ ...files }), {
    strict: true,
    limits: {
      files: Number.POSITIVE_INFINITY,
      bytes: Number.POSITIVE_INFINITY,
    },
    cacheHint: { ttlMs: ONE_HOUR_MS, cacheScope: "public" },
  });
  return catalog;
};

/** Serves the Lighthouse skills on `server` through the MCP Skills extension; call it before connecting. */
export const attachLighthouseSkills = (
  server: McpServer,
  skills: SkillCatalog,
): void => {
  skills.attach(server);
};
