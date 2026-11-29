# Acceptance brief: story\-6709\-skills\-over\-mcp

## Slices

None.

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

None.

## Charter

None.

## Examination

None.
