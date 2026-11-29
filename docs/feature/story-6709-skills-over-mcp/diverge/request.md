# DIVERGE request — story-6709-skills-over-mcp

ADO: User Story #6709 "Serve the Lighthouse skills over MCP (Skills extension)", no parent Epic.
Job: `job-assistant-user-get-current-lighthouse-skills-from-the-server` in `docs/product/jobs.yaml`.

## The requester's words

source: requester-verbatim (original ADO #6709 description, written by the maintainer on 2026-11-27)

> https://modelcontextprotocol.io/community/working-groups/skills-over-mcp
>
> maybe a new/better way to distribute the Lighthouse skills?

source: requester-verbatim (chat, 2026-11-29)

> yes, important: pls do some reasearch we only want to do if this is a standard

source: requester-verbatim (chat, 2026-11-29)

> no, solve as part of this story. with the knowledge know, upate the story itself, and then we run throught he waves. move story to active. it's ok to have a major upgrade. important for this: we have more than one skill,and w eporbably add more over time, so it should acount for that

## Context the host gathered

source: host-summary

> Research of 2026-11-29: Skills over MCP is an official MCP extension, SEP-2640 "Skills Extension", Final,
> merged 2026-09-13, extension id `io.modelcontextprotocol/skills`, spec in `modelcontextprotocol/ext-skills`
> (`specification/beta/skills.mdx`, still the "beta" revision). Hosts: Claude (connectors, public beta),
> Claude Code (public beta, `/<server>:<skill>`), VS Code + GitHub Copilot (on by default since 1.147);
> ChatGPT/Codex planned; Claude Desktop and Cursor not listed. The TypeScript SDK carries it only in v2
> (`@modelcontextprotocol/server` 2.4.0, export `./ext/skills`: `memorySkillFiles`, `skillEntry`,
> `SkillCatalog`, `SkillsExtension`; `./ext/skills/node`: `loadSkills`, `nodeSkillFiles`; read from the published
> package 2.4.0 on 2026-11-29). lighthouse-clients uses `@modelcontextprotocol/sdk` ^1.26 (mcp-core, mcp-stdio) and ^1.29
> (mcp-http); latest 1.x is 1.32.2 with no skills support.
>
> lighthouse-clients (`/storage/repos/lighthouse-clients`): four skills under `skills/<name>/` (SKILL.md,
> optional references/*.md, evals/ never shipped); `scripts/pack-skills.sh` zips each into
> `<name>-skill.zip` on the GitHub release; `skills/skills.drift.test.ts` ties skill text to the tool names
> and `lh` commands of the same commit. MCP is served as stdio (npm `lighthouse-mcp-stdio`), an MCPB bundle,
> and `mcp-http` (npm + GHCR image). DISCOVER evidence and the job's open DIVERGE questions are in the job's
> `note` in `docs/product/jobs.yaml`.
