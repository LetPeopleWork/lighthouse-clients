# Architecture brief: story\-6709\-skills\-over\-mcp

## Paradigm

functional

## Shared records

### Decisions

#### D1

```text
Paradigm functional. The clients repo has no classes in production code; modules export readonly records, closure factories (createMcpCoreRuntime, askingOnceInThisProcess) and pure decision functions (resolveUsageDataSwitch), with effects in the transport bins. The new code follows that: a pure core that decides, a thin shell that reads files or the environment.
```

#### D2

```text
Where the skills come from: one bundler plugin, lighthouseSkillsPlugin (packages/mcp-core/build/lighthouseSkillsPlugin.ts), answers the import 'virtual:lighthouse-skills' with a module holding every served skill file. It is registered in packages/mcp-core/tsdown.config.ts (the published dist then carries the skill bytes, so npm, MCPB and the container need no extra file) and in the root vitest.config.ts (tests read the current skills/ folders with no build). Adding skills/<name>/ needs no code change: the next build picks it up. Rejected: a committed generated file (a new folder would need a regenerated commit, against P2); SDK loadSkills(path) at run time (Decision 1: no extra files at run time); a prebuild script writing a gitignored file (pnpm run ci runs test and typecheck before build, so the file would be missing).
```

#### D3

```text
Who owns 'what is a skill folder' in TypeScript: collectServedSkills (packages/mcp-core/build/collectServedSkills.ts), a pure function over an in-memory tree (folder -> relative path -> bytes) that readSkillTree (packages/mcp-core/build/readSkillTree.ts) reads from disk. Its rules are pack-skills.sh's: SKILL.md at the folder root, frontmatter name equal to the folder name, nothing under evals/ served. pack-skills.sh stays the zip owner and cannot change (Decision 3), and the SDK needs the rules in JavaScript, so this second implementation is justified; the contract test that compares the served files with the zips of the same commit keeps the two equal. skills.drift.test.ts keeps its own folder listing unchanged (it also checks description and the legacy skill/ folder); moving it onto collectServedSkills is a follow-up proposal, not in scope.
```

#### D4

```text
The build also refuses what the SDK would refuse. After collectServedSkills accepts the tree, the plugin loads it with SkillsExtension.load(memorySkillFiles(files), { strict: true, limits: { files: Infinity, bytes: Infinity } }) and fails the build with every SkillCatalogError problem, naming the folder. Reason: under strict the SDK would otherwise throw at server start, and without strict it silently skips the skill. DEVIATION, REQUEST TO OWNER (product): beyond pack-skills.sh this adds the spec rules the SDK checks (name of 1-64 lowercase letters, digits and single hyphens; description of 1-1024 characters); it adds no size limit.
```

#### D5

```text
skills/lighthouse/SKILL.md has a description of 1098 characters after YAML folding (measured with PyYAML), over the spec's 1024 that the SDK checks, so the SDK would refuse that skill. S6 shortens the description to at most 1024 characters with the same triggers; the zip gets the same shorter text. The maintainer reviews the wording at candidate review. The other three skills measure 982, 927 and 631.
```

#### D6

```text
Run time in mcp-core: lighthouseSkills.ts exports loadLighthouseSkills(): Promise<SkillCatalog>, which builds the catalog once per process from the virtual module (memorySkillFiles, strict, no size limits, the cache hint below), and attachLighthouseSkills(server, catalog, skillsSwitch), which calls catalog.attach(server) only when the switch serves skills. Each transport creates its McpServer, calls registerMcpTools as today, then attachLighthouseSkills before connecting. registerMcpTools is unchanged. mcp-core still reads no process.env and opens no file (ARCHITECTURE rule): the transports pass their env record in.
```

#### D7

```text
The off switch: skillsSwitchOf(env) in packages/mcp-core/src/skillsSwitch.ts returns SkillsSwitch = { served: boolean; warning?: string }, the same shape as UsageDataSwitch. LIGHTHOUSE_SKILLS_ENABLED trimmed and lower-cased: 'false' means off; unset, empty or 'true' means on; any other value means on with a warning that names the value and the two accepted values. A typo never stops the server and never hides the skills silently. stdio writes the warning to stderr (stdout is the protocol); mcp-http writes it with writeError at start.
```

#### D8

```text
Cache hint: ttlMs 3600000 (one hour), cacheScope public. The skills are the same for every caller and change only with the server version; an hour bounds staleness after an upgrade, and each file's sha256 digest lets a host see a change. The SDK default is 0 / private.
```

#### D9

```text
Stable bytes: the plugin emits each file as base64 decoded to a Uint8Array, keys sorted by path, no time stamp or build id. A served file's digest is the sha256 of its bytes in the repository at that commit, so a skill that did not change keeps the same digests from build to build, and any file type stays byte-exact.
```

#### D10

```text
Open item, approval again in Claude Code after a skill changes: this is host behaviour that the design cannot check. The design guarantees the digests change only when the bytes change. It stays open; owner: the maintainer, who checks it by hand in Claude Code on the first release where a skill changed.
```

#### D11

```text
Open item, the spec limits of 512 files and 16 MiB per skill: the SDK enforces them (a warning, or an error under strict) unless told otherwise. Scope says no new build limit, so the build passes limits of Infinity. Today the largest served skill is 5 files and about 100 KB. A host may decline a skill beyond the limits; that stays a residual risk owned by the product owner.
```

#### D12

```text
SDK v2 upgrade (S6 prefactoring): @modelcontextprotocol/sdk is replaced by @modelcontextprotocol/server 2.4.0 in mcp-core, mcp-stdio and mcp-http, @modelcontextprotocol/node 2.x in mcp-http (createMcpHandler plus toNodeHandler, keeping the node:http server, its /health, OAuth metadata and 401 routes, and one McpServer per request), and @modelcontextprotocol/client 2.4.0 as a dev dependency for tests. stdio uses serveStdio(factory), which serves 2025-era clients by default (legacy: 'serve'). zod moves to ^4.2. The MCPB manifest's node compatibility moves from >=18 to >=20, the SDK's engine floor.
```

#### D13

```text
Built tests: a new root script 'pnpm test:built' runs vitest with vitest.built.config.ts over *.built.test.ts, against the built dist (no aliases, no plugin). 'pnpm run ci' runs it after build, and the CI verify job runs it after its Build step. These are the only checks that the skill bytes really reach dist/bin.js, dist/mcpb-runtime.cjs and the container.
```

#### D14

```text
Formal verification: Quint model docs/feature/story-6709-skills-over-mcp/design/skillCatalogBuild.qnt covers the build decision (refuse every faulty folder at once, or serve every non-evals file of only valid folders) and the off switch (only false turns the extension off; tools never depend on it). quint run checked all seven invariants and each failed on its own mutant. The DISCUSS proposal 'Quint not relevant' is changed: these pure-function laws are claims and are checked. No model for serving over the wire: the SDK's skills/list, skills/get and resources/read have no shared state, multi-step protocol, concurrency or crash window in this design (the catalog is immutable after start); examples through the public port cover them. No liveness claim: nothing waits for another actor; each request is answered synchronously from an immutable catalog.
```

#### D15

```text
No user interface in this feature, so the loading look and failure look rule does not apply.
```

#### D16

```text
Second stressor walk over the finished design: (1) two processes in one container (impossible here: one process per container); (2) a skill file with CRLF line endings: bytes are kept as is, digest matches the zip; (3) a dotfile in a skill folder: zip -r packs it, the SDK walk skips names that start with '.', so the parity contract test would fail; collectServedSkills refuses a dotfile with the folder named, keeping zip and served equal; (4) a symlink in a skill folder: the in-memory record holds bytes only, so no symlink reaches the SDK; (5) node 18 user of MCPB: the manifest now says >=20, so the host refuses the install instead of a crash at start. Walkthrough only, not execution.
```

### Constraints

#### K1

```text
No bound on the number of skills or on a skill's size: none in the authority; the build passes size limits of Infinity (see the limits decision).
```

#### K2

```text
LIGHTHOUSE_SKILLS_ENABLED is a boolean: unset means true; only false turns skills off (Decision 6). Unknown values: on, with a warning (design choice, no authority bound).
```

#### K3

```text
pack-skills.sh, the zip names and the release assets stay unchanged (Decision 3); the CI check that every skill zip exists keeps passing.
```

#### K4

```text
Nothing under a skill's evals/ is ever served (P8).
```

#### K5

```text
The build fails, naming the folder, for a folder under skills/ with no SKILL.md or a frontmatter name that is not the folder name (P9); DEVIATION (wider): also for a name or description the SDK refuses, and for a dotfile inside a skill folder.
```

#### K6

```text
Node >=20 for the three MCP packages and the MCPB bundle (SDK v2 engine floor); the repo root already requires >=22.
```

#### K7

```text
Existing MCP tools keep their names, descriptions, input schemas, annotations and answers (P5).
```

#### K8

```text
Decision 1 (maintainer): the server gets the skills built in at build time. A build step collects every skills/<name>/ folder into the server code; npm, MCPB and container need no extra files; users cannot add their own skills.
```

#### K9

```text
Decision 2 (maintainer): skills are served by default; one setting turns them off. The name is in decision 6.
```

#### K10

```text
Decision 3 (maintainer): keep the zips. pack-skills.sh and the release assets stay unchanged; docs say which hosts get skills over MCP and which still need the zip.
```

#### K11

```text
Decision 4 (maintainer): a user with a skill zip installed who also gets it from the server is told by the install docs to remove the zip in a host with skills over MCP. No code.
```

#### K12

```text
Decision 5 (maintainer, answer 'Yes, a line in Agent Skills'): one line on the website Lighthouse page, in the Agent Skills section, saying which hosts load the skills from the MCP server, with zips for other hosts. The option description the maintainer chose named Claude, Claude Code and VS Code; that host list is host-reported beta support and is an open question below.
```

#### K13

```text
Maintainer, in chat, verbatim: 'we only want to do if this is a standard' / 'it's ok to have a major upgrade' / 'we have more than one skill, and we probably add more over time, so it should account for that'. Evidence note (desk, not maintainer words): SEP-2640 is Final.
```

#### K14

```text
Decision 6 (maintainer): the off setting is LIGHTHOUSE_SKILLS_ENABLED=false. It is a boolean; unset means true.
```

### Reuse

registerMcpTools

packages\/mcp\-core\/src\/index\.ts\:3335

Reuse

```text
Tools are registered exactly as today; skills attach beside it, so the tool path stays unchanged (P5).
```

createLocalLighthouseMcpServer

packages\/mcp\-stdio\/src\/localServer\.ts\:162

Extend

```text
The stdio server factory already owns McpServer creation and env; it gains the skills attach and the switch.
```

startMcpHttpServer

packages\/mcp\-http\/src\/bin\.ts\:478

Extend

```text
Already builds one McpServer per request; the per-request server gains the attach of the one process-wide catalog.
```

resolveUsageDataSwitch

packages\/mcp\-http\/src\/bin\.ts\:296

Reuse

```text
Its { on, warning } shape and its never-stop-on-a-typo rule are the model for SkillsSwitch; the rule itself decides a different fact (usage data, default off), so skillsSwitchOf is a new owner, not a shared one.
```

pack\_folder

scripts\/pack\-skills\.sh\:32

Reuse

```text
Stays the zip owner, unchanged (Decision 3), and is the producer the parity contract test compares against.
```

frontmatterProblemsOf

skills\/skills\.drift\.test\.ts\:258

Reuse

```text
Test-only check, left unchanged; not used as the build owner because it lives in a test file and keeps a legacy skill/ fallback.
```

collectServedSkills

packages\/mcp\-core\/build\/collectServedSkills\.ts\:1

CreateNew

```text
No TypeScript code decides the folder rules for a build today; the only owners are a bash script that must stay unchanged and a test.
```

skillsSwitchOf

packages\/mcp\-core\/src\/skillsSwitch\.ts\:1

CreateNew

```text
No setting for skills exists; both transports need the same rule, so it lives once in mcp-core as a pure function over the env record.
```

McpServer

packages\/mcp\-core\/src\/index\.ts\:86

Replace

```text
The v1 McpServer (@modelcontextprotocol/sdk 1.x) has no Skills extension; it is replaced by @modelcontextprotocol/server 2.4.0's McpServer, whose SkillsExtension and memorySkillFiles (read in the published 2.4.0 package) serve SEP-2640 and are reused as they are. SDK loadSkills (disk at run time) is not used: Decision 1.
```

### Impact

manifest

packages\/mcp\-core\/package\.json\:28

Changed

```text
sdk ^1.26 replaced by @modelcontextprotocol/server 2.4.0; zod ^4.2.
```

manifest

packages\/mcp\-stdio\/package\.json\:35

Changed

```text
sdk replaced by @modelcontextprotocol/server 2.4.0.
```

manifest

packages\/mcp\-http\/package\.json\:35

Changed

```text
sdk replaced by @modelcontextprotocol/server 2.4.0 and @modelcontextprotocol/node.
```

manifest

package\.json\:14

Changed

```text
Adds test:built, adds it to ci after build; dev dependency @modelcontextprotocol/client 2.4.0.
```

lock

pnpm\-lock\.yaml\:1

Changed

```text
New SDK packages.
```

build\-config

packages\/mcp\-core\/tsdown\.config\.ts\:3

Changed

```text
Registers lighthouseSkillsPlugin.
```

test\-config

vitest\.config\.ts\:3

Changed

```text
Registers lighthouseSkillsPlugin so tests resolve virtual:lighthouse-skills.
```

test\-config

tsconfig\.tests\.json\:10

Changed

```text
Includes packages/*/build/**/*.ts and vitest.built.config.ts.
```

public\-interface

packages\/mcp\-core\/src\/index\.ts\:120

Changed

```text
Exports loadLighthouseSkills, attachLighthouseSkills, skillsSwitchOf, SkillsSwitch; type imports move to @modelcontextprotocol/server.
```

implementation

packages\/mcp\-core\/src\/usageDataPort\.ts\:13

Migrated

```text
Elicitation types imported from @modelcontextprotocol/server.
```

implementation

packages\/mcp\-stdio\/src\/runtime\.ts\:1

Changed

```text
serveStdio(factory) instead of StdioServerTransport; prints the switch warning to stderr.
```

tests

packages\/mcp\-stdio\/src\/serverVersion\.test\.ts\:2

Migrated

```text
All existing stdio and http tests that import @modelcontextprotocol/sdk (13 files: stdio localServer, usageData, staleness, reports, reportsAcrossOwners, serverVersion, bin.insecure-fetch; http passthrough, answerSummaries, serverVersion, refinementVotes, usageData, reports e2e) move to @modelcontextprotocol/client and v2 transports; assertions unchanged.
```

packaging

packages\/mcp\-stdio\/mcpb\/manifest\.json\:32

Changed

```text
node >=20; S9 forwards LIGHTHOUSE_SKILLS_ENABLED from a boolean user_config.
```

packaging

packages\/mcp\-stdio\/mcpb\/launcher\.cjs\:17

UnchangedCompatible

```text
Still requires mcpb-runtime.cjs, which now carries the skills.
```

packaging

packages\/mcp\-http\/Dockerfile\:5

UnchangedCompatible

```text
Copies mcp-core/dist, which carries the skills; base node:26.
```

script

scripts\/pack\-skills\.sh\:1

UnchangedCompatible

```text
Decision 3.
```

tests

skills\/skills\.drift\.test\.ts\:1

UnchangedCompatible

```text
Reads skills/ directly; unaffected by the build plugin.
```

ci

\.github\/workflows\/ci\.yml\:57

Changed

```text
Runs pnpm test:built after Build; S9 adds the container skills check; the zip check is unchanged.
```

docs

ARCHITECTURE\.md\:96

Changed

```text
Section 6 and the skills paragraph say the servers serve the skills built in at build time, and the v2 transport wiring.
```

### Agreement

MCP wire protocol between the Lighthouse servers and assistant hosts

packages\/mcp\-stdio\/src\/runtime\.ts\:1

Producer

Migrated

```text
Moves to SDK v2; still serves 2025-era clients (legacy serve) and adds the skills extension.
```

MCP wire protocol between the Lighthouse servers and assistant hosts

packages\/mcp\-http\/src\/bin\.ts\:507

Producer

Migrated

```text
Moves to createMcpHandler with stateless legacy fallback; per-request server kept.
```

MCP wire protocol between the Lighthouse servers and assistant hosts

packages\/mcp\-stdio\/mcpb\/manifest\.json\:1

Consumer

UnchangedCompatible

```text
Hosts (Claude, Claude Code, VS Code, Cursor) keep the tools; hosts without the extension ignore it.
```

skills\/\<name\>\/ folder layout \(SKILL\.md\, references\/\, evals\/\)

skills\/README\.md\:8

Producer

UnchangedCompatible

```text
Layout unchanged; only the lighthouse description gets shorter.
```

skills\/\<name\>\/ folder layout \(SKILL\.md\, references\/\, evals\/\)

scripts\/pack\-skills\.sh\:32

Consumer

UnchangedCompatible

```text
Unchanged zip packer.
```

skills\/\<name\>\/ folder layout \(SKILL\.md\, references\/\, evals\/\)

packages\/mcp\-core\/build\/collectServedSkills\.ts\:1

Consumer

Migrated

```text
New consumer with the same rules; parity contract test.
```

### Not applicable

None.

### Boundaries

```text
MCP over stdio (runMcpStdioRuntime / dist/bin.js / dist/mcpb-runtime.cjs) and MCP over Streamable HTTP (startMcpHttpServer / mcp-http dist/bin.js / container); methods skills/list, skills/get, resources/read, tools/list, and the initialize/discover capability answer
```

#### Driven ports

```text
Build-time file system read of skills/ (readSkillTree, build shell only)
```

```text
Lighthouse REST API through createClient (unchanged)
```

```text
transports (mcp-stdio, mcp-http) -> mcp-core (lighthouseSkills, skillsSwitch, registerMcpTools) -> @modelcontextprotocol/server and client; build/lighthouseSkillsPlugin -> build/collectServedSkills (pure) <- build/readSkillTree (fs shell); mcp-core src never imports build/
```

#### Failures

##### B1

```text
A skill folder has no SKILL.md, a wrong name, a refused description or a dotfile
```

Refusal

```text
Build (tsdown) and every test importing mcp-core fail with one message listing each folder and fault
```

##### B2

```text
LIGHTHOUSE_SKILLS_ENABLED holds a value other than true or false
```

Refusal

```text
Skills stay on; stderr (stdio) or the start log (http) names the value and the accepted values
```

##### B3

```text
The SDK refuses the catalog at start (unreachable after the build check)
```

Refusal

```text
Server exits 1 with the SkillCatalogError problems on stderr
```

### Observations

```text
skills/list: the served skills (name, description, SKILL.md URI)
```

ListSkillsResult

```text
file bytes and references
```

```text
skills/get per skill: its resource manifest (URI, size, sha256 digest)
```

GetSkillResult

```text
content beyond its digest
```

```text
resources/read skill://<name>/<path>: the file content, or a not-found error
```

ReadResourceResult

```text
how the bytes were stored in the bundle
```

```text
The server's announced capabilities: extensions contains io.modelcontextprotocol/skills or not
```

ServerCapabilities

```text
which skills are served
```

```text
The build: exit status and the message naming every faulty folder
```

build exit \+ stderr

```text
which build step found it
```

```text
tools/list and tool call answers
```

ListToolsResult \/ CallToolResult

```text
the SDK version
```

### Equality

catalog

```text
Two catalogs are equal when they serve the same set of (skill URI, file URI, size, sha256) and the same name and description per skill.
```

### Constructors

collectServedSkills

\(tree\: SkillTree\) \=\> SkillBuildOutcome\; SkillBuildOutcome \= \{ kind\: \'built\'\; files\: Readonly\<Record\<string\, Uint8Array\>\> \} \| \{ kind\: \'refused\'\; problems\: readonly \{ folder\: string\; message\: string \}\[\] \}

skillsSwitchOf

\(env\: Readonly\<Record\<string\, string \| undefined\>\>\) \=\> SkillsSwitch\; SkillsSwitch \= \{ readonly served\: boolean\; readonly warning\?\: string \}

loadLighthouseSkills

\(\) \=\> Promise\<SkillCatalog\>

attachLighthouseSkills

\(server\: McpServer\, catalog\: SkillCatalog\, skillsSwitch\: SkillsSwitch\) \=\> void

### Laws

#### L1

```text
No file under a skill's evals/ is served, for every skill tree
```

Invariant

Application

collectServedSkills

##### Treatment

Broad

###### Generator

```text
skill trees: 0-4 folders with lowercase-hyphen names; per folder SKILL.md present or not, name matching or not, references/*.md 0-3, evals/ files 0-3 at depth 1-2
```

4 folders\, 8 files per folder

fast\-check default seed\, printed on failure

###### Must include

```text
a folder whose only extra file is evals/cases.json
```

3

```text
fast-check integrated shrinking
```

```text
Every key of the built record is checked to have no path segment 'evals' directly under the folder
```

```text
collectServedSkills that copies the whole folder
```

##### Evidence

docs\/feature\/story\-6709\-skills\-over\-mcp\/design\/skillCatalogBuild\.qnt

#### L2

```text
When the build succeeds, the served files are exactly the folder files minus evals/
```

Invariant

Application

collectServedSkills

##### Treatment

Broad

###### Generator

```text
valid skill trees as above
```

4 folders\, 8 files per folder

fast\-check default seed\, printed on failure

###### Must include

```text
a folder with references/ and evals/
```

3

```text
fast-check integrated shrinking
```

```text
Expected set computed from the generated tree by filtering paths, not by calling the collector
```

```text
collector that keeps only SKILL.md
```

##### Evidence

docs\/feature\/story\-6709\-skills\-over\-mcp\/design\/skillCatalogBuild\.qnt

#### L3

```text
A refused build names every faulty folder at once, and only those
```

Invariant

Application

collectServedSkills

##### Treatment

Broad

###### Generator

```text
skill trees with 0-4 faulty folders (no SKILL.md, wrong name, dotfile)
```

4 folders

fast\-check default seed\, printed on failure

###### Must include

```text
two faulty folders with different faults
```

2

```text
fast-check integrated shrinking
```

```text
The set of folders in problems equals the faulty set the generator built
```

```text
collector that stops at the first faulty folder
```

##### Evidence

docs\/feature\/story\-6709\-skills\-over\-mcp\/design\/skillCatalogBuild\.qnt

#### L4

```text
The served files of each skill equal its zip from the same commit, path and bytes
```

Refinement

Infrastructure

collectServedSkills

##### Treatment

Finite

###### Cases

```text
every folder under skills/ at the commit under test
```

```text
The domain is the repository's own finite set of skill folders; the zips are produced by the real pack-skills.sh
```

##### Evidence

skills\/skills\.served\.built\.test\.ts

#### L5

```text
LIGHTHOUSE_SKILLS_ENABLED: only false (trimmed, any case) turns skills off; unset, empty and true serve; other values serve with a warning naming the value
```

Invariant

Application

skillsSwitchOf

##### Treatment

Finite

###### Cases

```text
unset
```

```text
empty
```

```text
true
```

```text
TRUE
```

```text
false
```

```text
 False 
```

```text
0
```

```text
off
```

```text
Closed set of meaningful value classes
```

##### Evidence

docs\/feature\/story\-6709\-skills\-over\-mcp\/design\/skillCatalogBuild\.qnt

#### L6

```text
A served file's digest is the sha256 of its repository bytes, so rebuilding unchanged skills gives the same digests
```

RoundTrip

Infrastructure

lighthouseSkillsPlugin

##### Treatment

Broad

###### Generator

```text
byte arrays 0-64 KiB, including CRLF, NUL and invalid UTF-8
```

64 KiB

fast\-check default seed\, printed on failure

###### Must include

```text
a file with CRLF line endings
```

1

```text
fast-check integrated shrinking
```

```text
Decode the emitted base64 and compare bytes; node:crypto sha256 of the input equals the skills/get digest
```

```text
plugin that emits text through a UTF-8 string round trip
```

##### Evidence

packages\/mcp\-core\/build\/lighthouseSkillsPlugin\.ts

#### L7

```text
tools/list is the same with skills on and off
```

Invariant

Application

attachLighthouseSkills

##### Treatment

Finite

###### Cases

```text
switch on
```

```text
switch off
```

```text
Two-valued switch
```

##### Evidence

docs\/feature\/story\-6709\-skills\-over\-mcp\/design\/skillCatalogBuild\.qnt

### Refuted

None.

### Claims

#### C1

```text
No server bundle can serve a skill folder that breaks pack-skills.sh's rules or the SDK's spec rules
```

```text
An assistant loads a skill under a wrong name, with eval files, or the server fails at start
```

lighthouseSkillsPlugin

```text
skills/<name>/ folders at build time
```

collectServedSkills

loadLighthouseSkills

```text
build fails naming the folder; skills/list of a built server
```

```text
Someone hand-edits dist; a test that attaches SkillsExtension with its own files (no production path); the runtime strict load stays as the second check
```

### States

Admitted

```text
Skills served: extension announced, every skill listed
```

None.

Admitted

```text
Skills off: no extension announced, skills/list method not found, tools work
```

None.

Excluded

```text
A bundle with a skill that breaks the folder or spec rules
```

None.

Excluded

```text
An evals/ file served
```

None.

Unknown

```text
Whether a host asks the user to approve a changed skill again
```

maintainer

Unknown

```text
Which hosts load skills over MCP today (Product open item)
```

product\-owner

### Models

Quint

docs\/feature\/story\-6709\-skills\-over\-mcp\/design\/skillCatalogBuild\.qnt

##### Properties

builtOnlyFromValidFolders

Invariant

```text
A built catalog holds only folders with SKILL.md, a matching name and a description of 1-1024 characters
```

collectServedSkills

packages\/mcp\-core\/build\/collectServedSkills\.ts

evalsNeverServed

Invariant

```text
No served pair is a file under evals/
```

collectServedSkills

packages\/mcp\-core\/build\/collectServedSkills\.ts

everyOtherFileServed

Invariant

```text
When the build succeeds every non-evals file of every folder is served
```

collectServedSkills

packages\/mcp\-core\/build\/collectServedSkills\.ts

refusalNamesEveryFaultyFolder

Invariant

```text
A refusal names exactly the faulty folders, all at once
```

collectServedSkills

packages\/mcp\-core\/build\/collectServedSkills\.ts

offAnnouncesNothing

Invariant

```text
LIGHTHOUSE_SKILLS_ENABLED=false (any case) announces no skills extension
```

skillsSwitchOf

packages\/mcp\-core\/src\/skillsSwitch\.ts

onWhenNotFalse

Invariant

```text
Any other value, or unset, announces the extension when the build succeeded
```

skillsSwitchOf

packages\/mcp\-core\/src\/skillsSwitch\.ts

toolsIndependentOfSwitch

Invariant

```text
The tools are listed whatever the switch says
```

attachLighthouseSkills

packages\/mcp\-core\/src\/lighthouseSkills\.ts

##### Atoms

Action

collect

collectServedSkills

packages\/mcp\-core\/build\/collectServedSkills\.ts

None.

Action

skillsServed

skillsSwitchOf

packages\/mcp\-core\/src\/skillsSwitch\.ts

None.

State

tree

SkillTree

packages\/mcp\-core\/build\/readSkillTree\.ts

None.

State

outcome

SkillBuildOutcome

packages\/mcp\-core\/build\/collectServedSkills\.ts

None.

State

announcesSkills

attachLighthouseSkills

packages\/mcp\-core\/src\/lighthouseSkills\.ts

None.

State

toolsListed

registerMcpTools

packages\/mcp\-core\/src\/index\.ts

None.

Constant

DESCRIPTION\_LIMIT

SDK validateSkillEntry 1024

\@modelcontextprotocol\/server ext\/skills

None.

##### Assumptions

```text
Two folders and three file kinds per folder; description lengths 0, 1, 1024, 1025; switch values unset, true, false, FALSE, garbage. The bound covers every rule combination; folder count adds no new interaction because the rules are per folder.
```

```text
The tree is fixed for one build; no concurrency or crash window exists.
```

##### Mutants

###### N1

```text
folderIsValid drops the name check
```

###### Kills

builtOnlyFromValidFolders

###### N2

```text
served set keeps evals
```

###### Kills

evalsNeverServed

###### N3

```text
served set also drops references
```

###### Kills

everyOtherFileServed

###### N4

```text
refusal names only folder a
```

###### Kills

refusalNamesEveryFaultyFolder

###### N5

```text
switch compares case-sensitively, so FALSE serves
```

###### Kills

offAnnouncesNothing

###### N6

```text
switch serves only on the exact value true
```

###### Kills

onWhenNotFalse

###### N7

```text
tools registered only when skills are served
```

###### Kills

toolsIndependentOfSwitch

### Closure

```text
build refusal and served-file set
```

Safety

Pass

DesignedNotBuilt

```text
Quint invariants with mutant kills; the law tests are ATD's
```

##### Evidence

docs\/feature\/story\-6709\-skills\-over\-mcp\/design\/skillCatalogBuild\.qnt

```text
served catalog
```

Inhabitation

Pass

DesignedNotBuilt

```text
The four current folders pass the rules once the lighthouse description is at most 1024 characters (measured 1098, 982, 927, 631)
```

##### Evidence

None.

```text
skills over stdio, MCPB and http
```

PublicReachability

Pass

DesignedNotBuilt

```text
skills/ -> lighthouseSkillsPlugin -> virtual:lighthouse-skills -> loadLighthouseSkills -> attachLighthouseSkills -> createLocalLighthouseMcpServer / startMcpHttpServer -> skills/list
```

##### Evidence

None.

### Risks

#### Y1

Stressor

```text
Assumption: hosts support the skills extension
```

```text
Tools; zips on the release
```

```text
Host ignores the extension
```

```text
Tools break for a host without it
```

```text
Users of such hosts keep installing zips
```

product\-owner

#### Y2

Stressor

```text
Assumption: SDK v2 serves 2025-era clients like v1
```

```text
Every existing tool answer
```

```text
None
```

```text
A host that worked on 1.x cannot connect
```

```text
Covered by the migrated existing suite over in-memory and HTTP transports; hosts not tried by hand
```

crafter

#### Y3

SinglePointOfFailure

```text
The plugin is wired in tsdown.config.ts
```

```text
Build fails if the virtual module is unresolved
```

```text
None
```

```text
A dist with no skills
```

```text
pnpm test:built observes the built bins
```

acceptance\-designer

#### Y4

Stressor

```text
Assumption: a future description stays within 1024 characters
```

```text
No server ships with the skill dropped
```

```text
Build fails naming the folder
```

```text
Silent skip
```

```text
None
```

maintainer

#### Y5

Stressor

```text
Assumption: hosts keep approvals across skill changes
```

```text
Digests change only with bytes
```

```text
Host asks again
```

```text
Digest change without a byte change
```

```text
Unknown host behaviour
```

maintainer

#### Y6

Stressor

```text
Assumption: skills stay under 512 files and 16 MiB
```

```text
Served as is
```

```text
Host declines a large skill
```

```text
Build silently drops it
```

```text
No build limit by scope
```

product\-owner

#### Y7

Bypass

```text
Test code may attach SkillsExtension with its own files
```

```text
Production attaches only loadLighthouseSkills' catalog
```

```text
Test-only catalogs
```

```text
Production path with another catalog
```

```text
Architectural test confines the SDK skills import to lighthouseSkills.ts
```

acceptance\-designer

### Architectural tests

#### T1

```text
mcp-core production source (packages/mcp-core/src, every file, including ones added later) reads no process.env, imports no node:fs and does not import packages/mcp-core/build/; only transports read the environment and only the build shell reads skills/.
```

packages\/mcp\-core\/src\/architecture\.test\.ts

```text
pnpm vitest run packages/mcp-core/src/architecture.test.ts
```

### Contract tests

#### T2

```text
The files a built server serves for each skill are exactly the entries of that skill's zip from the same commit, byte for byte.
```

skills\/\<name\>\/ folder layout \(SKILL\.md\, references\/\, evals\/\)

scripts\/pack\-skills\.sh

packages\/mcp\-stdio\/dist\/bin\.js \(catalog from packages\/mcp\-core\/build\/collectServedSkills\.ts\)

```text
For every skill: the set of relative paths from skills/get resources equals unzip -Z1 of <name>-skill.zip, and resources/read bytes equal the unzipped bytes; a missing zip or a missing zip/unzip tool fails the test with its name.
```

skills\/skills\.served\.built\.test\.ts

```text
pnpm test:built skills/skills.served.built.test.ts
```

## Slices

### S6

#### Targets

packages\/mcp\-core\/build\/collectServedSkills\.ts

Create

None.

packages\/mcp\-core\/build\/readSkillTree\.ts

Create

None.

packages\/mcp\-core\/build\/lighthouseSkillsPlugin\.ts

Create

None.

packages\/mcp\-core\/src\/lighthouseSkills\.ts

Create

None.

packages\/mcp\-core\/src\/virtualLighthouseSkills\.d\.ts

Create

None.

\.changeset\/story\-6709\-skills\-over\-mcp\.md

Create

None.

packages\/mcp\-core\/src\/index\.ts

Extend

None.

packages\/mcp\-core\/src\/usageDataPort\.ts

Extend

None.

packages\/mcp\-core\/tsdown\.config\.ts

Extend

None.

packages\/mcp\-core\/package\.json

Extend

None.

packages\/mcp\-stdio\/package\.json

Extend

None.

packages\/mcp\-http\/package\.json

Extend

None.

packages\/mcp\-http\/src\/bin\.ts

Extend

None.

packages\/mcp\-stdio\/src\/localServer\.ts

Extend

None.

packages\/mcp\-stdio\/src\/runtime\.ts

Extend

None.

packages\/mcp\-stdio\/mcpb\/manifest\.json

Extend

None.

vitest\.config\.ts

Extend

None.

tsconfig\.tests\.json

Extend

None.

package\.json

Extend

None.

pnpm\-lock\.yaml

Extend

None.

\.github\/workflows\/ci\.yml

Extend

None.

skills\/lighthouse\/SKILL\.md

Extend

None.

ARCHITECTURE\.md

Extend

None.

packages\/mcp\-stdio\/src\/serverVersion\.test\.ts

Extend

None.

packages\/mcp\-stdio\/src\/localServer\.test\.ts

Extend

None.

packages\/mcp\-stdio\/src\/usageData\.test\.ts

Extend

None.

packages\/mcp\-stdio\/src\/staleness\.test\.ts

Extend

None.

packages\/mcp\-stdio\/src\/reports\.test\.ts

Extend

None.

packages\/mcp\-stdio\/src\/reportsAcrossOwners\.test\.ts

Extend

None.

packages\/mcp\-stdio\/src\/bin\.insecure\-fetch\.test\.ts

Extend

None.

packages\/mcp\-http\/src\/bin\.passthrough\.e2e\.test\.ts

Extend

None.

packages\/mcp\-http\/src\/answerSummaries\.e2e\.test\.ts

Extend

None.

packages\/mcp\-http\/src\/serverVersion\.e2e\.test\.ts

Extend

None.

packages\/mcp\-http\/src\/refinementVotes\.e2e\.test\.ts

Extend

None.

packages\/mcp\-http\/src\/usageData\.e2e\.test\.ts

Extend

None.

packages\/mcp\-http\/src\/reports\.e2e\.test\.ts

Extend

None.

packages\/mcp\-stdio\/src\/skills\.test\.ts

#### Verification

```text
pnpm vitest run packages/mcp-stdio/src/skills.test.ts
pnpm vitest run packages/mcp-core/build/collectServedSkills.test.ts packages/mcp-core/src/architecture.test.ts
pnpm build
pnpm test:built packages/mcp-stdio/src/skills.built.test.ts skills/skills.served.built.test.ts
```

#### Supports

packages\/mcp\-core\/build\/collectServedSkills\.test\.ts

packages\/mcp\-stdio\/src\/skills\.built\.test\.ts

skills\/skills\.served\.built\.test\.ts

packages\/mcp\-core\/src\/architecture\.test\.ts

vitest\.built\.config\.ts

None.

None.

#### Public oracle

```text
An MCP client (@modelcontextprotocol/client) connects to runMcpStdioRuntime({ LIGHTHOUSE_URL }) over the stdio transport given to serveStdio as an in-memory pair, calls skills/list, skills/get for each skill, resources/read for each listed file, tools/list, and resources/read skill://lighthouse/evals/cases.json. Second: collectServedSkills on fixture trees with a folder lacking SKILL.md and a folder named apart from its frontmatter. Built: the same client over a real stdio pipe to node packages/mcp-stdio/dist/bin.js.
```

```text
Skill names equal the folder names under skills/ (read with readdirSync in the test); each skill's file paths equal its folder's files minus evals/ and the bytes equal readFileSync; the evals read is a not-found error; tool names equal createMcpCoreRuntime(...).listTools(); the fixtures give a refusal naming both folders; the built bin serves the same names
```

```text
A server with no attach (skills/list method not found), a collector that keeps evals/, or a dist built without the plugin
```

##### Promises

P1

P5

P8

P9

#### Prefactoring

```text
L5: upgrade mcp-core, mcp-stdio and mcp-http from @modelcontextprotocol/sdk 1.x to @modelcontextprotocol/server 2.4.0 (+ @modelcontextprotocol/node for http, client 2.4.0 for tests) in its own refactor commit before any skill code; existing tests change only their SDK imports and transport wiring, never an assertion. Makes the follow-up (attach the SkillsExtension) possible: it exists only in v2.
```

```text
Every existing tool's name, schema, annotations and answer; server name and version; usage-data elicitation; the stdio and http start-up messages
```

packages\/mcp\-stdio\/src\/serverVersion\.test\.ts

##### Verification

```text
pnpm run ci
```

#### Records

##### Decisions

```text
Per-file prefactoring decisions. packages/mcp-core/src/index.ts: holds many types (split candidate); not-applicable in this slice, because S6 only changes its SDK import and adds export lines, and splitting a 3,378-line file is a separate improvement item. packages/mcp-http/src/bin.ts: several types (UsageDataSwitch, handles); not-applicable, S6 and S9 change only the server factory and transport lines. packages/mcp-stdio/src/localServer.ts: one exported function and one type; not-applicable. mcp-core/usageDataPort.ts: types of one concern; not-applicable, import change only. New files hold one function or one type each. Manifests, configs, workflow and Markdown: not-applicable, no types.
```

##### Constraints

None.

##### Reuse

None.

##### Impact

None.

##### Agreement

None.

##### Not applicable

reuse

```text
Each S6 target is covered by a shared reuse row (SDK Replace, registerMcpTools Reuse, createLocalLighthouseMcpServer and startMcpHttpServer Extend, collectServedSkills CreateNew, pack_folder Reuse); the other targets are manifests, configs, migrated tests, docs and the changeset, which decide no business rule.
```

impact

```text
The full impact closure for S6 is in the shared impact rows (three manifests, root package.json, lock, tsdown and vitest config, tsconfig.tests, mcp-core index exports, usageDataPort, stdio runtime, the 13 migrated SDK tests, MCPB manifest, ci.yml, ARCHITECTURE.md; launcher, Dockerfile, pack-skills.sh and drift test unchanged). New files have no consumer before this slice.
```

##### Boundaries

None.

##### Observations

None.

##### Equality

None.

##### Constructors

None.

##### Laws

None.

##### Refuted

None.

##### Claims

None.

##### States

None.

##### Models

None.

##### Closure

None.

##### Risks

None.

##### Architectural tests

None.

##### Contract tests

None.

### S7

#### Targets

None.

packages\/mcp\-core\/build\/lighthouseSkillsPlugin\.test\.ts

#### Verification

```text
pnpm vitest run packages/mcp-core/build/lighthouseSkillsPlugin.test.ts
```

#### Supports

None.

None.

None.

#### Public oracle

```text
The test copies skills/ to a temp root, adds skills/lighthouse-new/ with a valid SKILL.md and a references file, runs tsdown's build() API on a one-line entry that imports virtual:lighthouse-skills with lighthouseSkillsPlugin(tempRoot), loads the output, attaches it to an McpServer and lists skills with an in-memory MCP client
```

```text
skills/list holds every folder of the temp root, lighthouse-new included, and its files read back byte-equal; no source file outside the temp root was changed
```

```text
A plugin that lists folder names from a fixed table, or reads skills/ instead of its root
```

##### Promises

P2

#### Prefactoring

None.

#### Records

##### Decisions

None.

##### Constraints

None.

##### Reuse

None.

##### Impact

None.

##### Agreement

None.

##### Not applicable

prefactoring

```text
No production file changes in S7: the S6 plugin already takes its skills root; S7 adds only its oracle.
```

reuse

```text
No code target.
```

impact

```text
No code target.
```

##### Boundaries

None.

##### Observations

None.

##### Equality

None.

##### Constructors

None.

##### Laws

None.

##### Refuted

None.

##### Claims

None.

##### States

None.

##### Models

None.

##### Closure

None.

##### Risks

None.

##### Architectural tests

None.

##### Contract tests

None.

### S8

#### Targets

packages\/mcp\-core\/src\/skillsSwitch\.ts

Create

None.

packages\/mcp\-core\/src\/lighthouseSkills\.ts

Extend

None.

packages\/mcp\-core\/src\/index\.ts

Extend

None.

packages\/mcp\-stdio\/src\/localServer\.ts

Extend

None.

packages\/mcp\-stdio\/src\/runtime\.ts

Extend

None.

\.changeset\/story\-6709\-skills\-over\-mcp\.md

Extend

None.

packages\/mcp\-stdio\/src\/skillsSwitch\.test\.ts

#### Verification

```text
pnpm vitest run packages/mcp-stdio/src/skillsSwitch.test.ts packages/mcp-core/src/skillsSwitch.test.ts
```

#### Supports

packages\/mcp\-core\/src\/skillsSwitch\.test\.ts

None.

None.

#### Public oracle

```text
An MCP client connects to runMcpStdioRuntime over the in-memory stdio pair three times: env without LIGHTHOUSE_SKILLS_ENABLED, with LIGHTHOUSE_SKILLS_ENABLED=false, and with LIGHTHOUSE_SKILLS_ENABLED=maybe; each time it reads the server capabilities, calls skills/list and tools/list. skillsSwitchOf is called on the finite value table.
```

```text
Unset: io.modelcontextprotocol/skills announced and skills listed. false: no such extension, skills/list answers method not found, tools/list unchanged. maybe: skills served and stderr names 'maybe' and the values true and false. The table matches the switch law.
```

```text
Off still announcing the extension, off removing tools, or an unknown value turning skills off silently
```

##### Promises

P4

P10

#### Prefactoring

None.

#### Records

##### Decisions

None.

##### Constraints

None.

##### Reuse

None.

##### Impact

None.

##### Agreement

None.

##### Not applicable

prefactoring

```text
Per file: skillsSwitch.ts is new (one function, one type); lighthouseSkills.ts was created in S6 with one concern; index.ts adds export lines only (split not in scope, see S6); localServer.ts holds one function and one type; runtime.ts one function. Nothing to move.
```

reuse

```text
Covered by the shared reuse rows for skillsSwitchOf, createLocalLighthouseMcpServer and registerMcpTools.
```

impact

```text
skillsSwitch.ts is new; index.ts gains exports (shared public-interface row); localServer.ts and runtime.ts change only inside the stdio factory and start (shared rows); the changeset is release metadata.
```

##### Boundaries

None.

##### Observations

None.

##### Equality

None.

##### Constructors

None.

##### Laws

None.

##### Refuted

None.

##### Claims

None.

##### States

None.

##### Models

None.

##### Closure

None.

##### Risks

None.

##### Architectural tests

None.

##### Contract tests

None.

### S9

#### Targets

packages\/mcp\-http\/src\/bin\.ts

Extend

None.

packages\/mcp\-stdio\/mcpb\/manifest\.json

Extend

None.

\.github\/workflows\/ci\.yml

Extend

None.

\.changeset\/story\-6709\-skills\-over\-mcp\.md

Extend

None.

packages\/mcp\-http\/src\/skills\.e2e\.test\.ts

#### Verification

```text
pnpm vitest run packages/mcp-http/src/skills.e2e.test.ts
pnpm build
pnpm test:built packages/mcp-http/src/skills.built.test.ts packages/mcp-stdio/src/skills.mcpb.built.test.ts
docker build -f packages/mcp-http/Dockerfile -t mcp-http:skills .
docker run -d --rm --name mcp-http-skills -p 3333:3333 -e LIGHTHOUSE_URL=http://127.0.0.1:5000 -e HOST=0.0.0.0 mcp-http:skills
env LIGHTHOUSE_MCP_HTTP_URL=http://127.0.0.1:3333 pnpm test:built packages/mcp-http/src/skills.built.test.ts
docker stop mcp-http-skills
bash scripts/pack-skills.sh /tmp/lighthouse-skill-zips-6709
test -f /tmp/lighthouse-skill-zips-6709/lighthouse-skill.zip
test -f /tmp/lighthouse-skill-zips-6709/lighthouse-refinement-skill.zip
test -f /tmp/lighthouse-skill-zips-6709/lighthouse-daily-flow-review-skill.zip
test -f /tmp/lighthouse-skill-zips-6709/lighthouse-reports-skill.zip
```

#### Supports

packages\/mcp\-http\/src\/skills\.built\.test\.ts

packages\/mcp\-stdio\/src\/skills\.mcpb\.built\.test\.ts

None.

None.

#### Public oracle

```text
An MCP client over Streamable HTTP to startMcpHttpServer (in process), to node packages/mcp-http/dist/bin.js, and to the built container (LIGHTHOUSE_MCP_HTTP_URL points the built test at it); and a client over a stdio pipe to node packages/mcp-stdio/dist/mcpb-runtime.cjs. Each lists skills, reads their files and lists tools; the http server is also started with LIGHTHOUSE_SKILLS_ENABLED=false. CI then runs the unchanged zip check.
```

```text
Every path serves the same skill names and byte-equal files as the stdio server, no evals/ file, the same tool names as createMcpCoreRuntime(...).listTools(); off over http announces no extension; the four zips exist
```

```text
mcp-http not attaching the catalog, an MCPB bundle built without the plugin, or a container without the skills
```

##### Promises

P3

P5

P6

#### Prefactoring

None.

#### Records

##### Decisions

```text
mcp-http loads the catalog once per process in startMcpHttpServer and attaches it to every per-request McpServer (SkillsExtension serves any number of servers); skillsSwitchOf(env) runs in runMcpHttpRuntime and its warning goes to writeError. The MCPB manifest gains a boolean user_config skills_enabled (default true) forwarded as LIGHTHOUSE_SKILLS_ENABLED, because an MCPB host passes only the env its manifest names.
```

##### Constraints

None.

##### Reuse

None.

##### Impact

None.

##### Agreement

None.

##### Not applicable

prefactoring

```text
Per file: bin.ts (several types) changes only its server factory and start log, split not in scope; manifest.json, ci.yml and the changeset hold no types.
```

reuse

```text
Covered by the shared startMcpHttpServer Extend row; manifest.json, ci.yml and the changeset decide no rule.
```

impact

```text
Covered by the shared rows for mcp-http bin (agreement), MCPB manifest and ci.yml; the changeset is release metadata.
```

##### Boundaries

None.

##### Observations

None.

##### Equality

None.

##### Constructors

None.

##### Laws

None.

##### Refuted

None.

##### Claims

None.

##### States

None.

##### Models

None.

##### Closure

None.

##### Risks

None.

##### Architectural tests

None.

##### Contract tests

None.

### S10

#### Targets

README\.md

Extend

None.

packages\/mcp\-stdio\/README\.md

Extend

None.

packages\/mcp\-http\/README\.md

Extend

None.

skills\/README\.md

Extend

None.

README\.md

#### Verification

```text
git diff --stat -- README.md packages/mcp-stdio/README.md packages/mcp-http/README.md skills/README.md
```

#### Supports

None.

None.

None.

#### Public oracle

None.

#### Prefactoring

None.

#### Records

##### Decisions

```text
Prose-only slice, no oracle: verified by review and EXAMINE. Targets in this repository: README.md (which hosts get skills over MCP, remove an installed zip in such a host, LIGHTHOUSE_SKILLS_ENABLED=false), packages/mcp-stdio/README.md and packages/mcp-http/README.md (the setting), skills/README.md (the servers serve every folder built in). The Lighthouse docs page on AI integration and the website line live in the Lighthouse and website repositories, outside this working directory; the host owns those edits in the same feature. Precondition: the Product open item (verified host list) is closed before S10 starts.
```

##### Constraints

None.

##### Reuse

None.

##### Impact

None.

##### Agreement

None.

##### Not applicable

prefactoring

```text
Markdown only; no types.
```

reuse

```text
Prose only.
```

impact

```text
Prose only; no consumer.
```

##### Boundaries

None.

##### Observations

None.

##### Equality

None.

##### Constructors

None.

##### Laws

None.

##### Refuted

None.

##### Claims

None.

##### States

None.

##### Models

None.

##### Closure

None.

##### Risks

None.

##### Architectural tests

None.

##### Contract tests

None.

## ADRs

None.
