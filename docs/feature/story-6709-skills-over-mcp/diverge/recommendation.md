# Recommendation — story-6709-skills-over-mcp (revision 1)

Verdict: build the skill list into the server at build time [new] and serve it through the MCP Skills extension [new]. It scores 4.42 of 5, ahead of a skills folder shipped with each package [new] (4.08). The margin is 0.33 and rests mostly on start-up speed; see the sensitivities below. Scores and reasons: `taste-evaluation.md`.

Evidence status: the SDK facts below (`memorySkillFiles`, `skillEntry`, `SkillCatalog`, `SkillsExtension`, and in `ext/skills/node` `loadSkills`, `nodeSkillFiles`, in `@modelcontextprotocol/server` 2.4.0, `dist/ext/skills/index.d.mts` and `node.d.mts`, Node >= 20) were read from the published package by the host; I did not read the package. Host support (Claude and Claude Code in public beta, VS Code with GitHub Copilot on by default since 1.147; Claude Desktop and Cursor not listed) is host-reported and not verified by me. The extension text is still the "beta" revision, although SEP-2640 is Final.

## Top 3

### A skill list built into the server at build time [new] — Score 4.42
**Why it scores well**: The skill text is collected into the same build as the tools, so the skill version is the server version. That answers the job's main risk (a skill that names tools the server no longer has). No file read at start-up (T4 = 5). Nothing extra to ship in any delivery path. The SDK builds digests and runs the skill rule checks itself (`skillEntry`), so our part is small.
**Core trade-off**: A build step that collects `skills/*/`. Operators cannot add their own skills through this option alone.
**Key risk**: Two things in the real world, not in the code: the host support is beta, and approval in some hosts may bind to the file digests, so a changed skill asks the user again (keep skill bytes stable when nothing changed). The earlier "can the SDK register from memory" risk is closed by the host's reading of the 2.4.0 package.
**Hire criteria**: Choose it when the skills and the server are released together from one repo, as they are here.

### A skills folder shipped with each package [new] — Score 4.08
**Why it scores well**: Simple idea: the server reads a folder (`loadSkills`). A new skill is a new folder, no code change. Allows an operator folder later.
**Core trade-off**: The npm package, the MCPB bundle [new] and the container each need the folder shipped, and the path must resolve in the bundled CJS file, the ESM bin and the container. Each is a place where a skill can be missing without an error.
**Key risk**: A delivery path forgets the folder, and the server starts with no skills.
**Hire criteria**: Choose it if operators must add their own skills.

### A folder the user supplies [new] — Score 3.40
**Why it scores well**: Almost nothing to build (T1 = 5).
**Core trade-off**: The user must get a folder and point the server at it, which is the setup step the job wants to remove; the user also keeps the version match.
**Key risk**: Users run old folders against new servers, the drift the job names.
**Hire criteria**: Choose it for a team that curates its own skills.

## Recommended option
The skill list built into the server at build time [new]. Derivation: job outcome 2 (skill matches server) is met by construction; outcome 4 (no work per skill) is met because the build step walks `skills/*/`; the requester's constraint on a standard is met through the MCP Skills extension [new]; it scores highest on speed and on delivery-path work.

How each delivery path carries it (all through mcp-core [new: the shared MCP package in lighthouse-clients], which every path already bundles):
- stdio npm package: nothing extra; the skill text is in the bundled JS.
- MCPB bundle [new]: nothing extra; `mcpb-runtime.cjs` inlines mcp-core.
- mcp-http npm package and container: nothing extra; `dist` already holds mcp-core.
- New skill folder: add `skills/<name>/SKILL.md`; the build step picks it up and applies the same checks as `pack-skills.sh` (SKILL.md at root, frontmatter name equals folder name, `evals/` left out). No code change.
- Version match: the skill text is built in the same build and commit as the tools, and `skills.drift.test.ts` already ties it to those tools. A test can also compare the served text with the zip files [new] of the same commit, so the two cannot differ.
- Zip files [new]: `pack-skills.sh` stays as it is. This is a host inference, not the requester's words: Claude Desktop and Cursor are not listed as supporting the extension (host-reported), so those users still need the zips.

Always on or opt-in (cross-cutting decision, DISCUSS to confirm): serve always, with an off switch (one setting, for example `LIGHTHOUSE_SKILLS=off`). Reason: the spec says the host asks the user before a skill is loaded and binds approval to the file digests, so a served skill does nothing until the user agrees. Whether Claude Code asks again per version is unconfirmed: the working-group list points to https://code.claude.com/docs/en/mcp#use-skills-from-mcp-servers, and I could not find that section in the first 100,000 characters of the page. Opt-in on the server would add a concept (T2) and a setup step.

Items DESIGN must settle: the move to the MCP TypeScript SDK [new] v2 (`@modelcontextprotocol/server`) for mcp-core, mcp-stdio and mcp-http (the requester accepted a major upgrade; the 1.x line stays supported for at least six months after 2026-07-27); `ttlMs` and `cacheScope` values; the 512-file and 16 MiB limits (a build check); stable bytes between builds; the usage-data event for DEVOPS; bundler inlining in the three builds.

## Dissenting case
A skills folder shipped with each package [new] is 0.33 behind. It wins if operator-added skills become a requirement, or if the bundler cannot inline the collected text in one of the three builds. The first-place order holds for the weight sets tested (four sets, margin 0.12 to 0.33) and in the F sensitivity until it falls to a tie when the first option's feasibility is scored 1 (taste-evaluation.md section 5). The margin is small and rests on one criterion, start-up speed; with no weight on speed it is 0.12. Removed before scoring: skills as tools (not the standard). Lower: a folder the user supplies (3.40), fetch from the release (2.75; network at start-up), the Lighthouse backend holding the skills (2.63; a change in another repo).

## Decision for the DISCUSS wave
Proceed with a skill list built into the server at build time [new], served through the MCP Skills extension [new], always on with an off switch (DISCUSS to confirm), assuming beta host support is acceptable and that the major upgrade of the MCP TypeScript SDK [new] is delivered in the same story.

## Host note after peer review round 2

The reviewer found feasibility applied unevenly (N1): the build-time list carries the same three-build bundling risk as the shipped folder. Scored F = 4 like the folder, it gets 4.33 against 4.08 (margin 0.25). The order does not change. DESIGN checks the bundling in all three builds first.

## For the requester
Short answer: build the skill list into the server at build time [new], and serve it through the MCP Skills extension [new]. This is an official standard.

- What you get: the assistant reads all skills from the server it is already connected to. A skill always matches the server version.
- How a new skill works: you add one folder under `skills/`. The build finds it. No code change.
- The three ways to run the server (npm, MCPB bundle [new], container) need no extra files, because the skills are inside the server code.
- The major upgrade of the MCP software kit (SDK [new]) is part of this. You accepted it. The kit now has what we need to load skills built into the code.
- The standard text is still beta. Claude and Claude Code support is public beta. VS Code with GitHub Copilot has it on by default. These facts are from the host, not checked by me.
- Zip files [new] stay. This is not from you. It is my proposal, because Claude Desktop and Cursor do not list support.
- The server serves skills by default. The host asks the user before it loads a skill. One setting turns it off (to be confirmed in DISCUSS).
- Runner-up: a skills folder shipped with each package [new]. It is better only if people must add their own skills.

## DIVERGE-RESULT
verdict: PASS (peer review: 2 rounds; the last blocking item, [new] marks, fixed by the host after round 2)
artifacts: job-analysis.md, competitive-research.md, options-raw.md, taste-evaluation.md, recommendation.md (folder: docs/feature/story-6709-skills-over-mcp/diverge/)
recommended: a skill list built into the server at build time [new], served through the MCP Skills extension [new]; always on with an off switch (DISCUSS to confirm); weighted 4.42 of 5
dissent: a skills folder shipped with each package [new], 4.08; wins if people must add their own skills, or if the bundler cannot inline the text in one build
ranking: 1 build-time skill list 4.42; 2 shipped skills folder 4.08; 3 folder the user supplies [new] 3.40; 4 fetch from the release [new] 2.75; 5 Lighthouse backend holds the skills 2.63; removed before scoring: skills as tools (not the standard)
family read: largest mechanism family [new] holds 0.45 of the stated mass
decision: Proceed with a skill list built into the server at build time [new], served through the MCP Skills extension [new], always on with an off switch (DISCUSS to confirm), assuming beta host support is acceptable and the major SDK [new] upgrade ships in the same story.
