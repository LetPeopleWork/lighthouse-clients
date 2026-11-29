# Story 6709 — serve the Lighthouse skills over MCP

ADO User Story #6709 "Serve the Lighthouse skills over MCP (Skills extension)". No parent Epic. Size M (an MCP
SDK major upgrade across three packages, a build step, docs and one website line). Route: spine waves, then nwdes
at DELIVER. The feature workspace lives in lighthouse-clients because the code and its commits do; the product
authority (`docs/product/jobs.yaml`) stays in the Lighthouse repo.

- DISCOVER (2026-11-29): Lighthouse `docs/product/jobs.yaml`,
  `job-assistant-user-get-current-lighthouse-skills-from-the-server`. VALIDATED at low-to-medium confidence (desk
  evidence: release download counts, npm downloads, the SEP-2640 status, the SDK v2 package).
- DIVERGE (2026-11-29): `diverge/recommendation.md`. Two review rounds; the last blocking item ([new] marks) was
  fixed by the host. Top score: a skill list built into the server at build time (4.42; 4.33 with feasibility
  scored like the runner-up), runner-up a skills folder shipped with each package (4.08).
- DISCUSS (2026-11-29): promises, decisions and slices are in `handoff.json`; read them in `brief.md`.

## DISCUSS: maintainer decisions (2026-11-29)

Asked as options in two batches. The answers, as given (the chosen option label and its description):

1. Q1, how the server gets the skills: "Built in at build time" — a build step collects every `skills/<name>/`
   folder into the server code. npm, MCPB and container need no extra files. Fastest start-up. Users cannot add
   their own skills.
2. Q2, served by default: "On, with an off switch" — served by default; one setting (for example
   `LIGHTHOUSE_SKILLS=off`) turns it off. The name is superseded by decision 6.
3. Q3, the per-skill zips: "Keep the zips" — `pack-skills.sh` and the release assets stay unchanged; docs say
   which hosts get skills over MCP and which still need the zip.
4. Q4, a user who has a skill zip installed and also gets it from the server: "Docs tell them to remove the zip"
   — the install docs say: in a host with skills over MCP, remove the installed zip. No code.
5. Website (checklist): "Yes, a line in Agent Skills" — one line on the website's Lighthouse page (website repo,
   `src/pages/Lighthouse.tsx`, Agent Skills section) saying Claude, Claude Code and VS Code load the skills from
   the MCP server; zips for other hosts.
6. Off switch name (asked after the first product record, 2026-11-29): "LIGHTHOUSE_SKILLS_ENABLED=false" —
   boolean style; unset means true.

Earlier, in chat: "we only want to do if this is a standard" (met: SEP-2640 Final); "it's ok to have a major
upgrade" (the MCP TypeScript SDK 1.x to v2 is in scope); "we have more than one skill, and we probably add more
over time, so it should account for that" (a new skill folder is served with no code change).

### DISCUSS checklist

| Item | Answer |
|---|---|
| RBAC impact | N/A, because the feature adds no Lighthouse action, page or data. Skills are static text shipped with the client; serving them calls no Lighthouse API. Tools keep the caller's own Lighthouse permissions as today. |
| Lighthouse-Clients CLI / MCP | This feature IS a clients change: mcp-core, mcp-stdio, mcp-http and the MCPB bundle. No Lighthouse API route or DTO changes. Needs a clients release (manual version bump, see the clients release notes in memory); the `lh` CLI is unchanged. |
| Website marketing surface | Yes, one line in the Agent Skills section of the Lighthouse page (website repo, `src/pages/Lighthouse.tsx`), decision 5. No `docs/assets/` image changes. |
| Context map | Lighthouse-Clients is outside the backend's bounded contexts; ADR-270 shows it only as the consumer of the public HTTP API (open host service), which is unchanged. No new context, edge, glossary term or domain event. No Lighthouse UI surface (ADR-271): the surface is the user's assistant. ADR-270 and `ARCHITECTURE.md` §4 need no change. |
| Continuous-improvement backlog | Not applicable as stated: the rule is for a new feature Epic, and this is a Story without an Epic. To check at DESIGN anyway: open Continuous Improvement items that touch lighthouse-clients' MCP packages. |

## DESIGN: maintainer decisions (2026-11-29)

1. Build checks wider than `pack-skills.sh`: "1a" — the build refuses whatever the SDK would refuse (name pattern,
   description of 1 to 1024 characters, dotfiles in a skill folder) and names the folder at fault.
2. The `lighthouse` skill description is 1099 characters, over the spec's 1024: "2a" — the crafter shortens it in
   S6, keeping every trigger phrase; the maintainer reviews the wording at candidate review. The zip gets the same
   text.

## DELIVER: start-of-wave agreements (2026-11-29, before AFK)

- Rigor profile: S6 `thorough` (crafter, acceptance designer, architect `opus`; reviewers `sonnet`), because it
  carries the SDK v2 major upgrade and the walking skeleton. S7-S10 `standard` (`sonnet` / `haiku`). EXAMINE uses
  the reviewer model of the profile.
- AFK session options: slice wrap-up "Refactor + review" (mutation once, in the final gates); push "Yes, per slice,
  watch CI". Pushing to clients `main` publishes nothing until a package version is bumped.
- UI sketch (S10, approved as "Use this copy"): the website's Agent Skills section gets one line under the heading:
  "Use Claude, Claude Code or VS Code with GitHub Copilot? Connect the Lighthouse MCP server and all skills come with
  it, always matching your server version. For other assistants, download the zips below." The docs
  (`docs/aiintegration.md` and the clients README) add which hosts load skills from the MCP server, "remove an
  installed skill zip in such a host", and that `LIGHTHOUSE_SKILLS_ENABLED=false` turns it off. The host list is
  verified again before S10 writes it.
- Host list re-check (2026-11-29 11:14, maintainer answered "A"): only Claude Code (public beta since v2.1.331)
  and VS Code with GitHub Copilot (on by default since 1.147) are confirmed to load skills over the MCP Skills
  extension; Claude web and desktop are unconfirmed (sources: the ext-skills implementations list and the MCP
  client matrix, both undated). The line becomes: "Use Claude Code or VS Code with GitHub Copilot, or another
  assistant that supports the MCP Skills extension? Connect the Lighthouse MCP server and all skills come with it,
  always matching your server version. For other assistants, download the zips below." The docs name the same
  hosts.
- No other UI in this feature.

## DEVOPS (2026-11-29, AFK)

**Platform lens: no material platform risk beyond what DESIGN already records.** The changes to the platform
are the CI verify job running `pnpm test:built` after `pnpm build` (DESIGN, S6 and S9), the MCPB manifest's
node floor moving from >=18 to >=20 (the SDK v2 floor; the MCPB runtime is Node 20+ in every host that loads
MCPB today), and the mcp-http container rebuilt on the same Dockerfile (unchanged). There is no new
environment, secret, endpoint or persisted data, and nothing new to roll back: a bad release is rolled back by
publishing the previous package versions, as today. Pushing to `main` publishes nothing until a changeset bumps
a version (`ci.yml`, job `unpublished`).

**Usage-data event: N/A in this Story, because** the clients send usage data only as events Lighthouse
already counts (`packages/client/src/usageData.ts`, "by the names Lighthouse already counts for the web"), and
only after a tool call with the user's consent (`packages/mcp-core/src/usageDataPort.ts`). A skill read
(`skills/get`, `resources/read`) is not a tool call and makes no Lighthouse request. A "served skill read"
event needs a new `UsageDataEventName` value in the Lighthouse backend, released before a client can send it,
and a decision on how consent is asked outside a tool call. That would make this Story wait on a backend
release. Proposed follow-up (for the maintainer to raise, not created in AFK): a Story for a name-only event
`McpSkillRead`, sent with the next tool call's consented usage data. It answers the riskiest assumption (users
load the served skills). Until then, the evidence is the zip download counts falling or not after release.
