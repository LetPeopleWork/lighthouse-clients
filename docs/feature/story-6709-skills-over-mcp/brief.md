# Product brief: story\-6709\-skills\-over\-mcp

## Request

```text
ADO #6709. Original: 'https://modelcontextprotocol.io/community/working-groups/skills-over-mcp — maybe a new/better way to distribute the Lighthouse skills?' Maintainer, 2026-11-29: 'we only want to do if this is a standard' / 'solve as part of this story ... it's ok to have a major upgrade. important for this: we have more than one skill, and we probably add more over time, so it should account for that'
```

## Work

M

```text
An assistant connected to the Lighthouse MCP server gets every Lighthouse skill of that server's version through the official MCP Skills extension (SEP-2640), with no download or setup per skill; a new skill folder is served with no code change.
```

### Rework

None.

## Promises

### P1

Outcome

```text
An assistant connected to the Lighthouse MCP server lists and reads every Lighthouse skill of that server's version, with no download or setup per skill.
```

#### Amendment

```text
Host, DISCUSS revision round 1 (reviewer finding N-5)
```

```text
Plain wording; protocol method names move to the slice observation.
```

### P2

Outcome

```text
A new skill folder under skills/ is served in the next build, with no code change to the server, so the set of served skills can grow over time.
```

#### Amendment

```text
Host, DISCUSS revision round 1 (reviewer finding N-4)
```

```text
A new folder is served only after the next build; say so.
```

### P3

Outcome

```text
The skills are served over stdio (npm package), the MCPB bundle, and mcp-http (npm package and container).
```

#### Amendment

None.

### P4

Outcome

```text
Skills are served by default. Setting LIGHTHOUSE_SKILLS_ENABLED=false turns them off; when the setting is unset, skills are on.
```

#### Amendment

```text
Maintainer decision 6, 2026-11-29
```

```text
The off setting name is now confirmed.
```

### P5

Outcome

```text
The existing MCP tools behave as before after the upgrade to the MCP TypeScript SDK v2.
```

#### Amendment

None.

### P6

Outcome

```text
The per-skill zips stay on the release unchanged, for hosts without skills over MCP. The existing CI check that every skill zip exists shows it.
```

#### Amendment

```text
Host, DISCUSS revision round 1 (reviewer finding B-4)
```

```text
Name the observable check for the zips.
```

### P7

Outcome

```text
P7a: The clients README tells a reader which hosts get skills over MCP. It tells a user with an installed skill zip to remove it in such a host. It names the setting LIGHTHOUSE_SKILLS_ENABLED=false.
```

#### Amendment

```text
Host, DISCUSS revision round 1 (reviewer finding B-1)
```

```text
P7 split into P7a (clients README) and P7b (Lighthouse docs page and website line); both stay in this feature.
```

### P8

Scenario

```text
A skill's evals folder is never served
```

```text
A skill folder holds SKILL.md, references and an evals folder
```

```text
An MCP client reads the files of that skill
```

```text
The client sees SKILL.md and the references, and no file from evals/. Source: existing scripts/pack-skills.sh contract; not a maintainer request.
```

#### Amendment

```text
Host, DISCUSS revision round 1 (reviewer finding N-8)
```

```text
Add the source of the scenario.
```

### P9

Scenario

```text
A broken skill folder stops the build
```

```text
A folder under skills/ has no SKILL.md, or its frontmatter name is not the folder name
```

```text
The server is built
```

```text
The build fails and names the folder; no server with a wrong skill is produced. Source: existing scripts/pack-skills.sh contract; not a maintainer request.
```

#### Amendment

```text
Host, DISCUSS revision round 1 (reviewer finding N-8)
```

```text
Add the source of the scenario.
```

### P10

Scenario

```text
Skills off announces no skills
```

```text
LIGHTHOUSE_SKILLS_ENABLED=false is set
```

```text
An MCP client connects and asks what the server supports
```

```text
The server announces no skills extension and lists no skills, and its tools still work
```

#### Amendment

```text
Maintainer decision 6, 2026-11-29
```

```text
The off setting name is now confirmed.
```

### P11

Outcome

```text
P7b: The Lighthouse docs page on AI integration (Lighthouse repository) tells a reader which hosts get skills over MCP, to remove an installed zip in such a host, and the setting name LIGHTHOUSE_SKILLS_ENABLED=false. The Lighthouse page of the website has one line in Agent Skills saying which hosts load the skills from the MCP server, with zips for other hosts. The host list is verified first (see the open question).
```

#### Amendment

None.

## Scope

```text
Serving every skills/<name>/ folder through the MCP Skills extension from mcp-core, over stdio, the MCPB bundle and mcp-http (npm and container), with skill text built in at build time.
```

```text
The upgrade of mcp-core, mcp-stdio and mcp-http to the MCP TypeScript SDK v2 (a major upgrade is accepted), with the existing tools unchanged.
```

```text
Build checks equal to pack-skills.sh: SKILL.md at the folder root, frontmatter name equal to folder name, evals/ left out. Source: existing scripts/pack-skills.sh contract; not a maintainer request. No new build limits.
```

```text
On by default, one off setting (LIGHTHOUSE_SKILLS_ENABLED=false); docs in the clients README and the Lighthouse docs page on AI integration (Lighthouse repository), and one website line in the Agent Skills section (website repository). All three are in this feature.
```

```text
Operator or user added skills (a folder the operator supplies): not possible with built-in skills; the maintainer chose build-time skills.
```

```text
Changes to pack-skills.sh, the zip names or the release assets; code that detects or removes an installed zip (docs only); any Lighthouse API, RBAC, UI or bounded-context change; the lh CLI.
```

## Decisions

```text
Decision 1 (maintainer): the server gets the skills built in at build time. A build step collects every skills/<name>/ folder into the server code; npm, MCPB and container need no extra files; users cannot add their own skills.
```

#### Status

Confirmed


```text
Decision 2 (maintainer): skills are served by default; one setting turns them off. The name is in decision 6.
```

#### Status

Confirmed


```text
Decision 3 (maintainer): keep the zips. pack-skills.sh and the release assets stay unchanged; docs say which hosts get skills over MCP and which still need the zip.
```

#### Status

Confirmed


```text
Decision 4 (maintainer): a user with a skill zip installed who also gets it from the server is told by the install docs to remove the zip in a host with skills over MCP. No code.
```

#### Status

Confirmed


```text
Decision 5 (maintainer, answer 'Yes, a line in Agent Skills'): one line on the website Lighthouse page, in the Agent Skills section, saying which hosts load the skills from the MCP server, with zips for other hosts. The option description the maintainer chose named Claude, Claude Code and VS Code; that host list is host-reported beta support and is an open question below.
```

#### Status

Confirmed


```text
Maintainer, in chat, verbatim: 'we only want to do if this is a standard' / 'it's ok to have a major upgrade' / 'we have more than one skill, and we probably add more over time, so it should account for that'. Evidence note (desk, not maintainer words): SEP-2640 is Final.
```

#### Status

Confirmed


```text
Decision 6 (maintainer): the off setting is LIGHTHOUSE_SKILLS_ENABLED=false. It is a boolean; unset means true.
```

#### Status

Confirmed


```text
Open question, the maintainer decides: verify the host list (Claude, Claude Code, VS Code load skills from MCP; Claude Desktop and Cursor not listed) before the docs and the website line are written. It is host-reported beta support, not verified.
```

#### Status

Open

Product

```text
Design fact to check, not a product promise: does a changed skill ask the user for approval again in Claude Code (hosts may bind approval to file digests)? Also for Design: keep skill bytes stable when a skill did not change; the spec limits of 512 files and 16 MiB (no new build limit is in scope beyond the pack-skills.sh checks); and a test that compares served skill text with the zip contents of the same commit.
```

#### Status

Open

Design

```text
Quint judgment: not relevant for any value. Listing and reading static skills, a two-state off switch and a build check leave no order, repeat or shared-total question.
```

#### Status

Proposed


## Journey

```text
A flow coach (persona of job-assistant-user-get-current-lighthouse-skills-from-the-server) updates the Lighthouse MCP server in a host with skills over MCP
```

```text
not supplied
```

```text
The assistant lists the server skills; the host (not Lighthouse) asks the user to approve loading them
```

```text
not supplied
```

```text
The assistant follows the skills that match the running server version; a user with an old zip removes it
```

```text
not supplied
```

```text
Branch: the user declines; the tools still work and no skill is loaded
```

```text
not supplied
```

## Slices

### S6

```text
Walking skeleton: an MCP client over stdio, on the SDK v2 build, lists the Lighthouse skills (skills/list) and reads their files (skills/get); no evals/ file is served; a folder with no SKILL.md or a wrong frontmatter name fails the build; the existing tools still answer as before.
```

#### Promises

P1

P5

P8

P9

#### Depends on

None.

#### Slice work

M

```text
The assistant gets the skills of the running server version with no per-skill setup.
```

##### Rework

None.

### S7

```text
After the next build, an MCP client sees a skill from a newly added skills/<name>/ folder, with no code change.
```

#### Promises

P2

#### Depends on

S6

#### Slice work

S

```text
More skills can be added over time at no code cost.
```

##### Rework

None.

### S8

```text
With LIGHTHOUSE_SKILLS_ENABLED=false, an MCP client sees no skills extension announced and no skills; with it unset, skills are served; tools work in both cases.
```

#### Promises

P4

P10

#### Depends on

S6

#### Slice work

S

```text
A user or operator can turn the served skills off.
```

##### Rework

None.

### S9

```text
An MCP client sees the same skills, and the existing tools answer as before, over the MCPB bundle and over mcp-http (npm and container); the existing CI check that every skill zip exists still passes.
```

#### Promises

P3

P5

P6

#### Depends on

S6

#### Slice work

S

```text
Every way to run the server serves the skills; hosts without skills over MCP keep the zips.
```

##### Rework

None.

### S10

```text
A reader of the clients README, the Lighthouse docs page on AI integration and the website Agent Skills section sees which hosts get skills over MCP, that an installed zip should be removed in such a host (README and docs page), and the setting name LIGHTHOUSE_SKILLS_ENABLED=false.
```

#### Promises

P7

P11

#### Depends on

S6

S8

S9

#### Slice work

S

```text
A user knows which hosts load skills from the server and what to remove.
```

##### Rework

None.
