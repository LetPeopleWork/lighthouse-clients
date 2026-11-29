# Acceptance brief: story\-6709\-skills\-over\-mcp

## Slices

### S6

##### Covers

P1

```text
An assistant connects to the local Lighthouse MCP server over stdio, lists its skills, gets each skill and reads every file it lists.
```

```text
One skill per skill folder in the repository; each skill lists exactly its folder's files without the evals folder; each file's digest is the sha256 of its repository bytes and its content equals those bytes.
```

```text
The assistant has every Lighthouse skill of this server version, complete and unchanged, with no download or setup per skill.
```

##### Disposition

Tested

packages\/mcp\-stdio\/src\/skills\.test\.ts

the local MCP server\'s skills \> gives an assistant every Lighthouse skill with all its files\, byte for byte\, and none of its evals

```text
A server that serves the files with the right bytes but lists them under a different skill name taken from the folder instead of the frontmatter; both are equal by the build check, so this is accepted.
```

###### Obligations




##### Covers

P8

```text
An assistant asks the local server directly for the lighthouse skill's evals cases file, which exists in the repository.
```

```text
The read is refused as resource not found for that address.
```

```text
An assistant can never load the maintainer's eval cases, even by asking for them by name.
```

##### Disposition

Tested

packages\/mcp\-stdio\/src\/skills\.test\.ts

the local MCP server\'s skills \> refuses to serve a skill\'s evals file as not found

```text
A server that refuses every read with a not-found answer; the first scenario reads every listed file and would fail it.
```

###### Obligations


##### Covers

P5

```text
An assistant connects to the local server over stdio and lists its tools.
```

```text
The tool names and descriptions equal the shared tool table of the server core.
```

```text
After the SDK upgrade the assistant finds the same Lighthouse tools as before.
```

##### Disposition

Tested

packages\/mcp\-stdio\/src\/skills\.test\.ts

the local MCP server\'s skills \> still offers the assistant every Lighthouse tool\, as it did before

```text
A tool whose input schema or answer changed in the upgrade; those are held by the existing tool tests, which move to SDK v2 with their assertions unchanged.
```

###### Obligations

None.

##### Covers

P9

```text
The build checks three skill folders: a valid one, one with no SKILL.md, and one whose frontmatter name differs from its folder name.
```

```text
The build is refused, the refusal names exactly the two broken folders, and each problem says what is wrong.
```

```text
A broken skill folder stops the build and says which folder to fix, so no server ships a wrong skill.
```

##### Disposition

Tested

packages\/mcp\-core\/build\/collectServedSkills\.test\.ts

the build\'s check of the skill folders \> stops the build and names both folders when one has no SKILL\.md and another is named apart from its folder

```text
A refusal whose message names the folder but gives a wrong reason; only a non-empty reason is checked, since the wording is not pinned.
```

###### Obligations


##### Covers

P8

```text
The build checks generated skill trees of up to four folders, valid or broken, with up to three references and up to three evals files each, and a folder whose only extra file is evals cases.
```

```text
Whenever the build succeeds, no served file lies under a skill's evals folder.
```

```text
Eval cases never reach a built server, whatever the skill folders hold.
```

##### Disposition

Tested

packages\/mcp\-core\/build\/collectServedSkills\.test\.ts

the build\'s check of the skill folders \> never serves a file under a skill\'s evals folder \(L1\)

```text
A collector that refuses every tree; the next property requires valid trees to build.
```

###### Obligations



##### Covers

P1

```text
The build checks generated valid skill trees, and a folder with references and evals.
```

```text
The build succeeds and serves exactly each folder's files without the evals folder, byte for byte, the expected set computed by filtering the tree.
```

```text
Every file of a skill that an assistant needs is in the server, and nothing else.
```

##### Disposition

Tested

packages\/mcp\-core\/build\/collectServedSkills\.test\.ts

the build\'s check of the skill folders \> serves exactly every file of valid skill folders except their evals \(L2\)

```text
A collector that also accepts dotfiles; the refusal property covers dotfiles.
```

###### Obligations



##### Covers

P9

```text
The build checks generated skill trees with at least one broken folder, each fault chosen first: no SKILL.md, a wrong frontmatter name or a dotfile.
```

```text
The build is refused and the folders named in the problems are exactly the broken ones.
```

```text
One failed build lists every broken skill folder at once, and no correct one.
```

##### Disposition

Tested

packages\/mcp\-core\/build\/collectServedSkills\.test\.ts

the build\'s check of the skill folders \> refuses a build that has broken folders\, naming every broken folder and only those \(L3\)

```text
A collector that names a broken folder twice; folders are compared as a set.
```

###### Obligations


##### Covers

P1

```text
An assistant starts the built stdio server with node over a real pipe and lists its skills.
```

```text
One skill per skill folder in the repository.
```

```text
The published server carries the skills itself; nothing else needs to be installed.
```

##### Disposition

Tested

packages\/mcp\-stdio\/src\/skills\.built\.test\.ts

the built stdio server \> serves the Lighthouse skills that are built into it

```text
A built server that lists the skills but serves stale bytes; the zip parity test reads every file of the built server.
```

###### Obligations

None.

##### Covers

P8

```text
The release zips are packed by the real packing script from the same commit; an assistant on the built stdio server gets each skill and reads every file.
```

```text
For every skill folder the served file paths equal the zip entries and each file's bytes equal the unzipped bytes; a missing zip or tool fails naming it.
```

```text
A skill loaded from the server is the same skill as the zip a user may have installed.
```

##### Disposition

Tested

skills\/skills\.served\.built\.test\.ts

the skills a built server serves \> are\, for every skill\, exactly the files of that skill\'s release zip\, byte for byte

```text
Both the zip and the server leave out a file wrongly in the same way; the in-process scenario compares the served files with the repository folder.
```

###### Obligations



##### Covers

P1

```text
Every production source file of the server core, including files added later, is scanned.
```

```text
None reads the process environment, imports the file system or imports the build shell.
```

```text
Every way to run the server gets the same built-in skills; the core never reads skill files at run time.
```

##### Disposition

Tested

packages\/mcp\-core\/src\/architecture\.test\.ts

mcp\-core\'s production source \> reads no environment\, opens no file and never reaches into the build shell

```text
A file that reaches the environment through a computed property name; only the plain process.env spelling is found.
```

###### Obligations


##### Covers

P1

```text
The off setting is given each value of its table, and generated file bytes pass the bundler plugin.
```

```text
Only false turns skills off and tools stay the same in both states; served digests equal the sha256 of the repository bytes for any bytes.
```

```text
Not observed in this slice; covered where the switch and the plugin test are built.
```

##### Disposition

NotTested

```text
The off switch and the plugin byte round trip are built by later slices: the switch values and the on and off tool lists by the off switch slice, generated bytes with CRLF through the bundler plugin by the new skill folder slice, whose oracles drive them. S6 has no off switch and declares no plugin test.
```

acceptance designer of S8 \(L5\, L7\) and S7 \(L6 generated bytes\)

### S7

##### Covers

P2

```text
A new skill folder with a valid skill file, a reference file and an evals file is added to a copy of the skills root, the server is built against that root, and an assistant lists the skills
```

```text
The listed skills are every folder of that root, the new one included, its files read back byte for byte, no listed skill serves any evals file, and the repository's own skills folder is unchanged
```

```text
A skill added as a folder reaches assistants with the next build and no code change, without its evals files
```

##### Disposition

Tested

packages\/mcp\-core\/build\/lighthouseSkillsPlugin\.test\.ts

serve a skill folder added to skills\/ with no change to the server code

```text
A plugin that serves a fixed list of skills, or reads the repository skills folder instead of the root it is given, would fail; one that drops or alters the new reference bytes, or serves any skill's evals files, would also fail. Equality with the release zips and a folder taking effect without a rebuild are not observed.
```

###### Obligations



### S8

##### Covers

P4

```text
An operator starts the local server with the skills setting unset, an assistant connects, lists skills and tools
```

```text
The skills extension is announced, the lighthouse skill is listed and the tools equal the shared tool table
```

```text
Skills are on by default and tools work
```

##### Disposition

Tested

packages\/mcp\-stdio\/src\/skillsSwitch\.test\.ts

serves the skills and the tools when the setting is unset

```text
The lighthouse skill is listed by name but its files are missing or altered, or the other skill folders are not served
```

###### Obligations

None.

##### Covers

P4

```text
An operator starts the local server with the setting mistyped as maybe, an assistant connects
```

```text
Skills are served, tools unchanged, and stderr names maybe and the accepted values true and false
```

```text
A typo never hides the skills silently and the operator is told the accepted values
```

##### Disposition

Tested

packages\/mcp\-stdio\/src\/skillsSwitch\.test\.ts

keeps the skills on and says on stderr which values are accepted when the setting is mistyped

```text
The warning goes to stdout, or names only the value, or skills turn off on an unknown value
```

###### Obligations


##### Covers

P4

P10

```text
An operator starts the local Lighthouse server with skills switched off, an assistant connects, asks what the server supports, sends a raw skills list request and lists tools
```

```text
No skills extension is announced, the raw skills list request is refused as method not found, and the tools equal the shared tool table
```

```text
The assistant sees no skills and every Lighthouse tool still works
```

##### Disposition

Tested

packages\/mcp\-stdio\/src\/skillsSwitch\.test\.ts

announces no skills and lists none\, yet keeps every tool\, when skills are switched off

```text
The extension is not announced but the server still answers skills list requests, or the tools are removed with the skills
```

###### Obligations


##### Covers

P4

P10

```text
The skills setting is read for unset, empty, true in several cases, false in several cases, unknown values and unrelated variables
```

```text
Only false (trimmed, any case) turns skills off; unset, empty and true serve without warning; unknown values serve with a warning naming the value, true and false; other variables are ignored
```

```text
Operators get one predictable on and off rule across transports
```

##### Disposition

Tested

packages\/mcp\-core\/src\/skillsSwitch\.test\.ts

the skills setting

```text
Case-sensitive false only, no trimming, or off for any value other than true
```

###### Obligations


### S9

##### Covers

P3

```text
An assistant connects over Streamable HTTP to the shared server with the skills setting unset, lists its skills and reads every file of each
```

```text
It gets exactly the skill folders of the repository, each with every file but the evals, byte for byte, each digest the sha256 of the repository bytes
```

```text
The assistant sees every Lighthouse skill, complete and identical to the repository's
```

##### Disposition

Tested

packages\/mcp\-http\/src\/skills\.e2e\.test\.ts

gives an assistant every Lighthouse skill with all its files\, byte for byte\, and none of its evals

```text
Files changed after the build; a server that lists the right names but serves a stale or re-encoded copy of a file would fail.
```

###### Obligations








##### Covers

P3

```text
The assistant reads an evals file of the lighthouse skill over HTTP
```

```text
The read is refused as resource not found for that address
```

```text
The assistant never receives a skill's test data
```

##### Disposition

Tested

packages\/mcp\-http\/src\/skills\.e2e\.test\.ts

refuses to serve a skill\'s evals file as not found

```text
A server that refuses every read under the skill would pass this one; the byte check of the listed files rules that out.
```

###### Obligations



##### Covers

P3

```text
The assistant lists the skills twice on one shared server, each request served by a fresh per-request server
```

```text
Both lists name exactly the repository skill folders
```

```text
Every request sees the skills, not only the first
```

##### Disposition

Tested

packages\/mcp\-http\/src\/skills\.e2e\.test\.ts

serves the skills to a second assistant and a second request on the same server\, not only the first

```text
A server that shares one attached server across requests is accepted, which is allowed; one that attaches skills to the first request only fails.
```

###### Obligations


##### Covers

P5

```text
The assistant lists the tools of the shared HTTP server with the skills on
```

```text
Names and descriptions equal the shared tool table
```

```text
The tools answer as before the upgrade
```

##### Disposition

Tested

packages\/mcp\-http\/src\/skills\.e2e\.test\.ts

still offers the assistant every Lighthouse tool\, as it did before

```text
A tool whose behaviour changed while its name and description stayed; tool results are covered by the tool tests, not here.
```

###### Obligations



##### Covers

P3

```text
The operator starts the shared server with the skills setting false, then ' False ' with spaces and capitals
```

```text
No skills extension announced, a raw skills list request refused as method not found, and the tools unchanged
```

```text
With skills off the assistant sees no skills and every tool still works
```

##### Disposition

Tested

packages\/mcp\-http\/src\/skills\.e2e\.test\.ts

announces no skills and lists none\, yet keeps every tool\, when the skills setting is \%j

```text
A server that announces the extension but lists none fails the announce check; one that switches off for every value fails the on cases.
```

###### Obligations






##### Covers

P3

```text
The operator starts the shared server with the skills setting empty, true, or TRUE
```

```text
Skills and tools served, and nothing written to stderr
```

```text
Accepted settings keep skills on without a warning
```

##### Disposition

Tested

packages\/mcp\-http\/src\/skills\.e2e\.test\.ts

serves the skills and the tools\, and says nothing on stderr\, when the skills setting is \%j

```text
None found: any stderr line fails the empty-stderr check.
```

###### Obligations





##### Covers

P3

```text
The operator starts the shared server with a mistyped skills setting: maybe, 0, or off
```

```text
Skills and tools stay served; exactly one stderr line names the value and the accepted values true and false
```

```text
A typo never hides the skills silently and the operator is told
```

##### Disposition

Tested

packages\/mcp\-http\/src\/skills\.e2e\.test\.ts

keeps the skills on and warns on stderr which values are accepted when the skills setting is \%j

```text
A server that treats 0 or off as off fails the served check; one that warns twice fails the exactly-one check.
```

###### Obligations




##### Covers

P3

```text
An assistant connects over HTTP to the built npm server (node dist/bin.js) or to the built container named by the running address, lists the skills and reads every file
```

```text
Exactly the repository skill folders, every file but the evals, byte for byte with the sha256 digests
```

```text
The npm package and the container serve the same complete skills
```

##### Disposition

Tested

packages\/mcp\-http\/src\/skills\.built\.test\.ts

serves every Lighthouse skill with all its files\, byte for byte\, and none of its evals

```text
A container image built from an older commit than the test reads; a build without the bundler plugin lists nothing and fails.
```

###### Obligations







##### Covers

P5

```text
The assistant lists the tools of the built HTTP server (npm bin or container)
```

```text
Names and descriptions equal the shared tool table
```

```text
The built server offers the same tools as before
```

##### Disposition

Tested

packages\/mcp\-http\/src\/skills\.built\.test\.ts

still offers the assistant every Lighthouse tool\, as it did before

```text
A tool whose behaviour changed with name and description unchanged.
```

###### Obligations



##### Covers

P3

```text
The built npm server is started with LIGHTHOUSE_SKILLS_ENABLED=false and an assistant connects
```

```text
No skills extension announced, a raw skills list request refused as method not found, tools unchanged
```

```text
The shipped server honours the off setting
```

##### Disposition

Tested

packages\/mcp\-http\/src\/skills\.built\.test\.ts

announces no skills and lists none\, yet keeps every tool\, when the built server is started with skills off

```text
Known limit: no automated test runs the off setting against the container. The container honours the switch because it runs the same dist/bin.js; the host observed this once by a probe on the mcp-http:skills image built from HEAD 3421ae7 (off: initialize names no skills extension and a raw skills/list POST to /mcp returns -32601; true: extension announced and all four skills listed), not by an automated test.
```

###### Obligations





##### Covers

P3

```text
An assistant starts the MCPB bundle runtime over a stdio pipe and lists and reads the skills
```

```text
Exactly the repository skill folders, every file but the evals, byte for byte with the sha256 digests
```

```text
The desktop bundle serves the same complete skills
```

##### Disposition

Tested

packages\/mcp\-stdio\/src\/skills\.mcpb\.built\.test\.ts

serves every Lighthouse skill with all its files\, byte for byte\, and none of its evals

```text
A bundle built from an older checkout than the test reads would fail the byte check; a bundle without the plugin lists nothing and fails.
```

###### Obligations







##### Covers

P5

```text
The assistant lists the tools of the MCPB bundle runtime
```

```text
Names and descriptions equal the shared tool table
```

```text
The bundle offers the same tools as before
```

##### Disposition

Tested

packages\/mcp\-stdio\/src\/skills\.mcpb\.built\.test\.ts

still offers the assistant every Lighthouse tool\, as it did before

```text
A tool whose behaviour changed with name and description unchanged.
```

###### Obligations



##### Covers

P3

```text
The MCPB bundle runtime is started with LIGHTHOUSE_SKILLS_ENABLED=false
```

```text
No skills extension announced, a raw skills list request refused as method not found, tools unchanged
```

```text
A bundle with skills off shows no skills and keeps every tool
```

##### Disposition

Tested

packages\/mcp\-stdio\/src\/skills\.mcpb\.built\.test\.ts

announces no skills and lists none\, yet keeps every tool\, when the bundle is started with skills off

```text
None found: a runtime that ignores the setting announces the extension and fails.
```

###### Obligations





##### Covers

P3

```text
The MCPB manifest is read as an MCPB host reads it
```

```text
A boolean user setting skills_enabled defaulting to true, forwarded to the server as LIGHTHOUSE_SKILLS_ENABLED
```

```text
A user of the desktop bundle can switch the skills off, and they are on by default
```

##### Disposition

Tested

packages\/mcp\-stdio\/src\/skills\.mcpb\.built\.test\.ts

lets a user of an MCPB host switch the skills off with a yes\-or\-no setting that is on by default

```text
How a given MCPB host renders a boolean is not observed here.
```

###### Obligations


##### Covers

P6

```text
The existing check packs every skill folder into its release zip and compares the zip entries and bytes with what a built server serves
```

```text
Every skill has its zip, and its entries equal the served files, byte for byte
```

```text
Hosts without skills over MCP keep their zips, identical to what the server serves
```

##### Disposition

Tested

skills\/skills\.served\.built\.test\.ts

are\, for every skill\, exactly the files of that skill\'s release zip\, byte for byte

```text
An unchanged pack script is not re-proved here; the host runs it and the four zip files as verification commands.
```

###### Obligations



##### Covers

P3

```text
The unchanged build checks run: the build refusing faulty skill folders, and mcp-core reading no environment or file
```

```text
A refused build names every faulty folder and only those; mcp-core source keeps to its boundary
```

```text
A broken skill folder stops the build instead of reaching a user
```

##### Disposition

Tested

packages\/mcp\-core\/build\/collectServedSkills\.test\.ts

refuses a build that has broken folders\, naming every broken folder and only those \(L3\)

```text
The source-boundary rule is observed by the architecture test beside it, which the host runs as its own verification command.
```

###### Obligations




## Expectations

### Rows

#### E1

##### Promises

P1

```text
A user connects an MCP-capable assistant to the Lighthouse MCP server and can list every Lighthouse skill of that server's version and read each one, without downloading or installing anything per skill.
```

```text
The oracle may see a list but not that every skill is readable in full, nor that no per-skill setup is needed.
```

yes

None.

None.

#### E2

##### Promises

P2

```text
A new skill folder added under skills/ appears among the served skills after the next build, with no change to server code.
```

```text
Oracle may check only current skills, not that a freshly added folder is picked up without code edits, nor that it is absent before rebuild.
```

yes

None.

None.

#### E3

##### Promises

P3

```text
The same skills are listed and readable through stdio (npm package), the MCPB bundle, and mcp-http (npm package and container).
```

```text
An oracle on one transport cannot show the others; the MCPB bundle and container are installed artifacts a unit check does not see.
```

yes

yes

None.

#### E4

##### Promises

P4

```text
With LIGHTHOUSE_SKILLS_ENABLED unset the server serves skills; with it set to false it serves none.
```

```text
Other values (empty, true, mixed case) and the unset case on every transport may go unobserved.
```

yes

None.

None.

#### E5

##### Promises

P5

```text
Every existing MCP tool still lists and returns the same results as before the SDK v2 upgrade, on each transport.
```

```text
Oracle may check tool names only, not input schemas, outputs or error behavior versus the previous version.
```

yes

None.

None.

#### E6

##### Promises

P6

```text
The per-skill zips are still produced on the release, unchanged in content, and the existing CI check that every skill zip exists still passes.
```

```text
Existence check does not show zip content is unchanged or that evals stay excluded as before.
```

yes

None.

None.

#### E7

##### Promises

P7

```text
The clients README names which hosts get skills over MCP, tells a user with an installed skill zip to remove it in such a host, and names LIGHTHOUSE_SKILLS_ENABLED=false.
```

```text
A text check cannot show the host list is correct or that the advice is clear to a reader.
```

no

None.

None.

#### E8

##### Promises

P8

```text
Reading a skill through MCP shows SKILL.md and its references but no file from its evals folder.
```

```text
Oracle may check one skill or listing only, not a direct read of an evals path by name.
```

yes

None.

None.

#### E9

##### Promises

P9

```text
Building the server with a skills/ folder lacking SKILL.md, or whose frontmatter name differs from the folder name, fails and names that folder; no server artifact results.
```

```text
Oracle may see failure without the folder being named, or a stale artifact left behind.
```

yes

None.

None.

#### E10

##### Promises

P10

```text
With LIGHTHOUSE_SKILLS_ENABLED=false, a client asking what the server supports sees no skills extension and no skills, and the tools still work.
```

```text
Capability announcement and tool use on every transport may not both be observed.
```

yes

None.

None.

#### E11

##### Promises

P11

```text
The Lighthouse AI integration docs page names hosts that get skills over MCP, says to remove an installed zip there, and names LIGHTHOUSE_SKILLS_ENABLED=false; the website Lighthouse page has one Agent Skills line on this with zips for other hosts.
```

```text
Host list correctness (open question) and the website one-line limit are not seen by a text check; website lives outside the clients repo.
```

no

None.

None.

### Waivers

#### E5

```text
The maintainer, 2026-11-29 11:56, option A
```

```text
2026-11-29T10:57:16Z
```

```text
Tool call results cannot be observed source-blind here: no Lighthouse server runs for the examination. The waiver covers that observation gap only.
```

```text
EXAMINE saw the 54 tools equal to npm 1.6.0 in name, description and input schema, except the JSON Schema dialect marker (draft-07 to 2020-12), which the changeset names. The tool results are covered by the repository's unit and e2e tests, green in every pre-commit hook and in CI.
```

#### E11

```text
The maintainer, 2026-11-29 11:56, option A
```

```text
2026-11-29T10:57:16Z
```

```text
The website line lives in another repository that the examination cannot read. The waiver covers that observation gap only.
```

```text
EXAMINE read and confirmed the Lighthouse docs page (docs/aiintegration.md). The website diff was slice-reviewed against the approved wording, and the website's lint, test and build are green.
```

## Charter

None.

## Examination

### E1

met

#### Observations

```text
skills-served stdio/mcpb/http (unset): announces io.modelcontextprotocol/skills; skills/list answers 4 skills (lighthouse, -daily-flow-review, -refinement, -reports) equal to the 4 folders under skills/; every file's served bytes sha256 equal the listed sha256 and are identical across the 3 transports (11 files). stderr empty. Container transport not run: LIGHTHOUSE_MCP_HTTP_URL unset, probe refused.
```

### E2

met

#### Observations

```text
skills-with-extra-folder lighthouse-newprobe (temp copy, build exit 0): served 5 skills incl. lighthouse-newprobe; real skills/ tree sha unchanged before and after. Baseline real build serves 4.
```

### E3

met

#### Observations

```text
skills-served stdio/mcpb/http (unset): announces io.modelcontextprotocol/skills; skills/list answers 4 skills (lighthouse, -daily-flow-review, -refinement, -reports) equal to the 4 folders under skills/; every file's served bytes sha256 equal the listed sha256 and are identical across the 3 transports (11 files). stderr empty. Container transport not run: LIGHTHOUSE_MCP_HTTP_URL unset, probe refused.
```

```text
Container at 127.0.0.1:3334 (server @letpeoplework/lighthouse-mcp-http 1.7.1). The nwdes probe skills-served container could not take the URL: the probe strips the env var and again said no container is running. I queried it myself with raw HTTP JSON-RPC (curl): initialize announces extensions io.modelcontextprotocol/skills {directoryRead:true}; skills/list returns the 4 skills with exactly the 11 file URIs seen on stdio (SKILL.md plus references, no evals); tools/list 54 tools; resources/read of skill://lighthouse/SKILL.md gives 30737 bytes sha256 7d994fa8...bd813f, equal to the stdio value; resources/read of skill://lighthouse/evals/cases.json gives -32602 not found. Only one file hash-checked on the container.
```

### E4

met

#### Observations

```text
skills-served --skills-enabled: unset/empty/true/maybe -> extension announced, 4 skills; maybe warns on stderr naming maybe and true/false. false and FALSE (stdio), false on mcpb and http -> capabilities: tools only, no extension, skills/list error -32601 Method not found, 54 tools listed in every case.
```

### E5

unmet

#### Observations

```text
tools-compare-published vs npm lighthouse-mcp-stdio 1.6.0: 54 vs 54 tools, same names, descriptions, input schemas identical except JSON-Schema dialect marker (built draft/2020-12, published draft-07) on every tool. Tool call results not compared (probe has no Lighthouse server). Tool names also 54 on stdio, mcpb and http.
```

observation_gap

#### Waiver

```text
The maintainer, 2026-11-29 11:56, option A
```

```text
2026-11-29T10:57:16Z
```

```text
Tool call results cannot be observed source-blind here: no Lighthouse server runs for the examination. The waiver covers that observation gap only.
```

```text
EXAMINE saw the 54 tools equal to npm 1.6.0 in name, description and input schema, except the JSON Schema dialect marker (draft-07 to 2020-12), which the changeset names. The tool results are covered by the repository's unit and e2e tests, green in every pre-commit hook and in CI.
```

### E6

met

#### Observations

```text
skill-zips: pack-skills.sh yields 4 zips (lighthouse, daily-flow-review, refinement, reports); every file inside is sha256-equal to skills/; lighthouse zip holds 5 files, others 2, no evals files. The CI existence check itself was not run.
```

### E7

met

#### Observations

```text
Clients README.md Skills section (read directly, the workspace public projection was empty): names hosts (Claude Code, VS Code with Copilot, assistants supporting the MCP Skills extension), says remove an installed zip in such a host, names LIGHTHOUSE_SKILLS_ENABLED=false. Lighthouse docs/aiintegration.md lines 311-313: remove installed zip, LIGHTHOUSE_SKILLS_ENABLED=false. Website Lighthouse page Agent Skills line not seen.
```

### E8

met

#### Observations

```text
skill-read stdio/mcpb/http skill://lighthouse/evals/cases.json: error -32602 Resource not found on all three. Listings on all three hold no evals path, only SKILL.md and references files.
```

```text
skills-served stdio/mcpb/http (unset): announces io.modelcontextprotocol/skills; skills/list answers 4 skills (lighthouse, -daily-flow-review, -refinement, -reports) equal to the 4 folders under skills/; every file's served bytes sha256 equal the listed sha256 and are identical across the 3 transports (11 files). stderr empty. Container transport not run: LIGHTHOUSE_MCP_HTTP_URL unset, probe refused.
```

### E9

met

#### Observations

```text
skills-with-extra-folder --broken no-skill-md and name-mismatch: build exit 1; error names the folder (skills/lighthouse-brokenone has no SKILL.md; skills/lighthouse-brokentwo SKILL.md named lighthouse-brokentwo-other but folder ships as lighthouse-brokentwo); server artifacts in temp copy: none; real skills/ unchanged.
```

### E10

met

#### Observations

```text
skills-served --skills-enabled: unset/empty/true/maybe -> extension announced, 4 skills; maybe warns on stderr naming maybe and true/false. false and FALSE (stdio), false on mcpb and http -> capabilities: tools only, no extension, skills/list error -32601 Method not found, 54 tools listed in every case.
```

### E11

unmet

#### Observations

```text
Clients README.md Skills section (read directly, the workspace public projection was empty): names hosts (Claude Code, VS Code with Copilot, assistants supporting the MCP Skills extension), says remove an installed zip in such a host, names LIGHTHOUSE_SKILLS_ENABLED=false. Lighthouse docs/aiintegration.md lines 311-313: remove installed zip, LIGHTHOUSE_SKILLS_ENABLED=false. Website Lighthouse page Agent Skills line not seen.
```

observation_gap

#### Waiver

```text
The maintainer, 2026-11-29 11:56, option A
```

```text
2026-11-29T10:57:16Z
```

```text
The website line lives in another repository that the examination cannot read. The waiver covers that observation gap only.
```

```text
EXAMINE read and confirmed the Lighthouse docs page (docs/aiintegration.md). The website diff was slice-reviewed against the approved wording, and the website's lint, test and build are green.
```
