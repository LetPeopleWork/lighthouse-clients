# Options (raw, unfiltered; no evaluation here)

Revision 1: the first curated set held 0.70 of the stated mass in one mechanism family. The separate-skills-package option was replaced by a user-supplied folder option, and the probabilities were restated by a written rule (see "Curation rule").

## HMW
How might we get every current Lighthouse skill, at the version of the server in use, into an assistant that is connected to that server, so that adding a skill later needs no work beyond adding its folder?

## Probabilities
`stated_probability` values are my stated estimates, not measurements. Tail = at most 0.2 inside the distribution the candidate was drawn from.

SDK facts used below were read from the published package `@modelcontextprotocol/server` 2.4.0 by the host (`dist/ext/skills/index.d.mts`, `dist/ext/skills/node.d.mts`, 2026-11-29); I did not read the package myself. It has `memorySkillFiles(files)` (in-memory adapter), `skillEntry(skillPath, files, {baseUri?})` (builds digests, sizes, frontmatter, rule checks), `SkillCatalog`, `SkillsExtension`, `SkillCatalogError`, and in `ext/skills/node`: `loadSkills(root, options?)` and `nodeSkillFiles(root)`. Node >= 20.

## SCAMPER (one distribution per lens, each sums to 1)

| Lens | Candidates (stated probability) |
|---|---|
| S Substitute (replace the zip install) | embedded skill list built at build time (0.50); folder read at start-up, shipped with the package (0.25); skills as tools (0.15, tail); one folder the user supplies (0.10, tail) |
| C Combine (merge with an adjacent thing) | skills folder ships as a files folder with mcp-core (0.50); skill text generated from the tool registry (0.30); skills ride in the Lighthouse backend release (0.20, tail) |
| A Adapt (borrow from other products) | bundled like GitHub MCP Server (0.40); run-time folder read like aitmpl / skillshare (0.25); fetched at run time like Hugging Face / Cloudflare (0.20, tail); user-supplied folder like skillshare (0.15, tail) |
| M Magnify (amplify version matching) | own versioned skills package that the servers depend on (0.60); per-skill version pins in a manifest (0.40) |
| P Put to other use | one folder the user supplies, the server ships none (0.35); package folder plus an operator setting for extra skills (0.35); the `lh` CLI installs the same skills (0.30) |
| E Eliminate | drop per-skill code with a folder convention (0.80); drop the zip packaging (0.20, tail) |
| R Reverse | host pulls from the MCP server (0.75); the Lighthouse backend holds the skills and the clients pull from it (0.25) |

## Crazy 8s supplements (one distribution, sums to 1)
- Opt-in switch on the server, off by default (0.45)
- Fetch of pinned zips from the GitHub release at first start, then cache (0.35) — becomes the fetch option below
- Serve each skill as one resource template instead of a manifest list (0.20, tail) — merged away: breaks the manifest rule of the standard

## Curation rule (how the six restated values come from the lens values)
Each curated option takes its stated probability from the FIRST lens listed in its SCAMPER origin; the six values are then divided by their sum, so the six sum to 1 (rounded to two decimals).

| Option | First lens, value | Share of the sum 1.65 |
|---|---|---|
| 1 embedded-skill-list | S 0.50 | 0.30 |
| 2 package-skills-folder | S 0.25 | 0.15 |
| 3 user-supplied-folder | P 0.35 | 0.21 |
| 4 fetch-from-release | A 0.20 | 0.12 |
| 5 backend-held-skills | C 0.20 | 0.12 |
| 6 skills-as-tools | S 0.15 | 0.10 (0.091 rounded up so the six sum to 1.00) |

## Curated six

### Option 1: embedded-skill-list
**Core idea**: The assistant lists and reads every skill from the server; the skill text was collected into the server code at build time.
**Key mechanism**: A build step walks `skills/*/`, leaves out `evals/`, and writes a generated module in mcp-core that holds each skill's files as text. At start-up the server passes them to `memorySkillFiles` and `skillEntry` (host-read facts above), which build the digests, sizes and frontmatter checks, and registers the skills with the extension. All three delivery paths already bundle mcp-core's output.
**Key assumption**: The bundler (tsdown) inlines the generated module in the npm build, the self-contained MCPB runtime and the container.
**SCAMPER origin**: S, A (bundled like GitHub MCP Server)
**Closest competitor**: GitHub MCP Server; mcp-use `build` embeds a snapshot
**name_origin**: coined (this wave minted it)
**stated_probability**: 0.30

### Option 2: package-skills-folder
**Core idea**: The server reads a `skills/` folder from disk when it starts; each delivery path ships that folder next to its code.
**Key mechanism**: npm `files` adds the folder; the MCPB bundle adds a `server/skills` folder; the container `COPY`s it. The server calls `loadSkills(path)` (host-read fact). An optional setting points at an extra folder for operator skills.
**Key assumption**: The path to the folder resolves the same way in the CJS MCPB bundle, the npm ESM bin and the container.
**SCAMPER origin**: S, C, P (aitmpl, skillshare)
**Closest competitor**: skillshare; aitmpl
**name_origin**: coined (this wave minted it)
**stated_probability**: 0.15

### Option 3: user-supplied-folder
**Core idea**: The server ships no skills; the user points it at a folder they keep, for example the unpacked release files or a checkout.
**Key mechanism**: One setting with a folder path (mounted into the container); the server calls `loadSkills(path)`.
**Key assumption**: The user keeps that folder current, so the version match is the user's job.
**SCAMPER origin**: P, A, S
**Closest competitor**: skillshare (local folder served by `skillshare mcp serve`)
**name_origin**: coined (this wave minted it)
**stated_probability**: 0.21

### Option 4: fetch-from-release
**Core idea**: The server downloads the skill zips of its own release tag from GitHub at first use and caches them.
**Key mechanism**: Version is the tag baked into the package; the server unpacks the same zips the release already publishes.
**Key assumption**: The machine has network access to GitHub; a stdio server may wait or fail at first start.
**SCAMPER origin**: A, Crazy 8s
**Closest competitor**: Hugging Face; Cloudflare
**name_origin**: coined (this wave minted it)
**stated_probability**: 0.12

### Option 5: backend-held-skills
**Core idea**: The Lighthouse server itself holds the skills and the MCP servers pass them through.
**Key mechanism**: The Lighthouse backend exposes its skills at an API path; the MCP server reads them at connect time and re-serves them.
**Key assumption**: The skill version should follow the Lighthouse backend, not the client package, and a backend release can carry client-side skill text.
**SCAMPER origin**: C, R
**Closest competitor**: Shopify, Glean (hosted skills of the service)
**name_origin**: coined (this wave minted it)
**stated_probability**: 0.12

### Option 6: skills-as-tools
**Core idea**: Two tools, list a skill and get a skill, return the skill text; no extension.
**Key mechanism**: Plain tool calls; works in every host.
**Key assumption**: Every host calls a tool to fetch a skill when it needs one.
**SCAMPER origin**: S
**Closest competitor**: Capgo, PostHog, SkillzBench mirror tools
**name_origin**: coined (this wave minted it)
**stated_probability**: 0.10

## Cross-cutting dimension (not an option): always on or opt-in
Applies to every option; decided in recommendation.md, not as a seventh option.

## Diversity test (3 points, plus mechanism family)

Family P = the skill bytes ship inside the package the user installs. Family U = the bytes come from outside the install, by the user's setup or by a download. Family S = another party serves them.

| Option | Family | Mechanism | Assumption about behaviour | Cost profile |
|---|---|---|---|---|
| 1 | P | build-time collection, read from memory | host pulls; text fixed at build | one build step; no per-delivery-path work |
| 2 | P | start-up folder read of a shipped folder | host pulls; path stable | packaging of a folder in each delivery path |
| 3 | U | start-up folder read of a user-owned folder | the user keeps the folder current | no packaging; setup per user |
| 4 | U | network fetch of pinned zips | user is online | network, cache, failure handling |
| 5 | S | backend pass-through | skill follows backend | change in the other repo and release |
| 6 | S | tool results | host calls tools | small code, not the standard |

Options 2 and 3 use the same loader call; they differ in who owns the bytes (package or user), which changes the version-match guarantee (kept by build versus kept by the user) and the cost (packaging versus user setup). All six differ on the three points.

## Head-clustering read
Restated distribution over the six: 1 = 0.30, 3 = 0.21, 2 = 0.15, 4 = 0.12, 5 = 0.12, 6 = 0.10 (sum 1.00).
Family P (options 1, 2) = 0.45. Family U (3, 4) = 0.33. Family S (5, 6) = 0.22. The largest family holds 0.45, at most 0.50: no single mechanism family dominates. In the first curated set family P held 0.70 (embedded, folder, separate package); the separate-package option was replaced by the user-supplied folder for that reason.
Tail candidates among the six (at most 0.2 in the lens they came from): 4 (A, 0.20), 5 (C, 0.20), 6 (S, 0.15). Their mechanisms differ from every head candidate (1, 2, 3). Head-clustering PASS (G3).

## Eliminated or merged during generation
- Separate skills package (own npm package and version): dropped from the curated six; same family as options 1 and 2 (bytes inside the install) and its version match is a dependency range. It would have scored third in round 0 (3.57). Not in the six, so it is not in the tail list.
- Skill text generated from the tool registry: merged away; skills are authored prose with evals, generation would lose that.
- Per-skill version pins: a variation of the separate package.
- `lh` CLI installs skills: a different job (CLI), not this one.
- Resource template per skill: breaks the manifest rule of the standard.
- Dropping zips: the maintainer's wish list does not say this; the host keeps zips for hosts without the extension (host inference).
- Opt-in switch: moved to the cross-cutting decision.
