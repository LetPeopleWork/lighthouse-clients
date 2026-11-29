# Competitive research — how other products serve a set of skills

Method: own WebSearch/WebFetch (no sub-agent), 2026-11-29. Spec facts are from the MCP site; implementation facts are from the working-group list, which often says "not stated". Where a fact is unconfirmed, it says so.

## Standard facts (what any option must meet)
Source: https://modelcontextprotocol.io/extensions/skills/overview and https://github.com/modelcontextprotocol/ext-skills/blob/main/specification/beta/skills.mdx
- Extension id `io.modelcontextprotocol/skills`; SEP-2640 Final (https://modelcontextprotocol.io/seps/2640-skills-extension).
- Server declares `resources` plus the extension; MUST implement `skills/list` and `skills/get`; files are read with `resources/read` at `skill://<name>/<file>`.
- Each skill entry carries a complete manifest: every file with `size` and `sha256` digest, computed from the bytes served. Limits: 512 files, 16 MiB per skill.
- Host binds user approval to the set of file URIs and digests: a changed file means a new approval. So the served bytes must be stable between server versions unless a skill really changed.
- `ttlMs` and digest are not version ids. The spec has no skill version field; "version matches the server" is something WE must guarantee through how we build.
- `skills/get` must answer for every skill served; unknown URI gives -32602. `directoryRead` is optional.
- Targets base protocol revision 2026-07-28 or later (v2 SDK era).

## Products and what they do

| Product | How it serves skills | Lesson for us | Source |
|---|---|---|---|
| GitHub MCP Server | Skills bundled in the binary, filtered by enabled toolsets; `directoryRead`; opt-in per the list | Bundled at build time; a skill is tied to a toolset, so a skill only shows when its tools exist (matches our job outcome 2). Demo PR #2428 used a `skill://index.json` too (closed demo; GA status unconfirmed) | https://github.com/modelcontextprotocol/ext-skills/blob/main/docs/implementations.md ; https://github.com/github/github-mcp-server |
| Langfuse, kernel-mcp-server, Splunk SC4S, authentik | Bundled skills, a small fixed set | Same pattern at small scale: skill text ships in the server artifact | implementations.md |
| mcp-use (TypeScript) | A `skills/` folder next to the server is found by convention; `mcp-use build` validates it and EMBEDS a snapshot, so production does not need the folder | Closest match to our "new folder, no code change" rule: folder convention in dev, embedded snapshot at ship time | https://docs.mcp-use.com/v2/typescript/server/skills.md |
| aitmpl, skillshare, Executor | Read a directory at run time (`directoryRead`) | Run-time folder read; works when the operator owns the folder | implementations.md |
| Hugging Face (hf-mcp-server) | Fetched at run time, HTTP transports only | Fetch model; no offline stdio | implementations.md ; https://github.com/huggingface/hf-mcp-server |
| Cloudflare API MCP server | Hosted, serves the `cloudflare/skills` repo, full manifests | Skills live in their own repo and the hosted server follows it; version tied to the hosted deploy | implementations.md ; https://github.com/cloudflare/mcp |
| Context7, OpenL Tablets, Univer | Built on the TypeScript SDK extension | Confirms a TS path exists (details of the SDK API not confirmed here) | implementations.md |
| FastMCP Skill Drop / FastMCP Gateway | Hosted upload of a skill or repo; plus tools | Hosted store model | https://gofastmcp.com/skill-drop |
| Capgo, SkillzBench, PostHog | Mirror TOOLS (list/get skill as tools) for hosts without the extension | Non-standard fallback. Useful as a warning: it works everywhere but is not the standard the maintainer requires | implementations.md |
| Experimental TS package | `@modelcontextprotocol/experimental-ext-skills` (also `@olaservo/ext-skills`) has a server entry that discovers skills and registers resources | Possible helper; maturity unconfirmed | https://socket.dev/npm/package/@olaservo/ext-skills |
| TypeScript SDK v2 | `@modelcontextprotocol/server`, runs on Node, Bun, Deno; v1 stays on a `v1.x` branch for at least six months after 2026-07-27 | Host read the published 2.4.0 package (`dist/ext/skills/index.d.mts`, `node.d.mts`, 2026-11-29; not read by me): `memorySkillFiles`, `skillEntry`, `SkillCatalog`, `SkillsExtension`, `SkillCatalogError`, and in `ext/skills/node` `loadSkills`, `nodeSkillFiles`; Node >= 20. So both in-memory and folder loading exist | https://github.com/modelcontextprotocol/typescript-sdk |

## Hosts (who benefits)
Host-reported in request.md, NOT verified by me: Claude (connectors, public beta), Claude Code (public beta, `/<server>:<skill>`), VS Code with GitHub Copilot (on by default since 1.147); ChatGPT/Codex planned; Claude Desktop and Cursor not listed. Client matrix: https://modelcontextprotocol.io/extensions/client-matrix.md (not read). "Per-version approval" in Claude Code comes from the working-group list (implementations.md); its docs link https://code.claude.com/docs/en/mcp#use-skills-from-mcp-servers did not show that section in the first 100,000 characters I fetched, so it is unconfirmed.

## Non-obvious alternatives (different category, same job)
- Plugin marketplaces (Claude Code plugins): a skill and its tools in one installable unit, updated by the host. Different carrier, same job; not available to MCPB/stdio users in other hosts.
- Tool-based mirror (Capgo, PostHog): skills as tool results.
- Self-describing server: put the workflow into tool descriptions and server `instructions`. Smaller, but cannot hold references/ files.

## What existing products assume
1. Skills ship inside the server artifact (GitHub, Langfuse, mcp-use) — assumes the skill team and server team release together. True for us (same repo, drift test).
2. A hosting operator owns a folder or a store (aitmpl, Cloudflare, FastMCP) — assumes a long-lived server. Our stdio and MCPB run on the user's machine.
3. Nobody solves "skill version = server version" in the protocol; they get it from building together.

Gate G2: 3+ real products, one non-obvious alternative, no generic claims. PASS.
