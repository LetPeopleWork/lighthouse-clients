# Taste evaluation (revision 1)

All scores are desk estimates against the code and the spec; no option was built. Revision 1 re-scores everything for the new option set and for the SDK facts the host read from the published package (`@modelcontextprotocol/server` 2.4.0, `dist/ext/skills/index.d.mts` and `node.d.mts`; not read by me).

## 0. Constraint gate (before DVF)
Requester constraint: "we only want to do if this is a standard".

| Option | Passes? |
|---|---|
| embedded-skill-list, package-skills-folder, user-supplied-folder, fetch-from-release, backend-held-skills | yes (serve through the MCP Skills extension) |
| skills-as-tools | NO: not the standard. Removed here. For the record its DVF would be D1 F5 V2 = 8, so only the gate removes it. |

## 1. DVF filter
Definitions (each 1-5; total under 6 is eliminated):
- D Desirability: does it deliver the validated job (assistant know-how matches the Lighthouse in use, no setup per skill)? 1 = no evidence of want, 5 = clear fit.
- F Feasibility: can lighthouse-clients build and ship it with the code, SDK and time it has? 1 = needs something unavailable, 5 = straightforward.
- V Viability: can the maintainer keep it going? Lighthouse clients are open source, so this is the cost of releasing and supporting it over time (not revenue). 1 = ongoing burden, 5 = near zero.

| Option | name_origin | D | F | V | Total | Avg | Reason |
|---|---|---|---|---|---|---|---|
| embedded-skill-list | coined | 5 | 5 | 4 | 14 | 4.67 | job met by construction; F 5 because the SDK has `memorySkillFiles` and `skillEntry` (digests and checks built in), so our part is a build step that collects the folders; V 4: a build step to keep |
| package-skills-folder | coined | 5 | 4 | 4 | 13 | 4.33 | job met; F 4: `loadSkills` exists, but three delivery paths each ship the folder and resolve its path; V 4: three packaging places to keep right |
| user-supplied-folder | coined | 2 | 5 | 2 | 9 | 3.00 | `loadSkills` makes it trivial (F 5); but the user must set up the folder and keep it current, which is the job's pain (D 2); users carry a version-match burden and support (V 2) |
| fetch-from-release | coined | 4 | 2 | 3 | 9 | 3.00 | needs network; stdio and MCPB run on user machines; GitHub rate limits |
| backend-held-skills | coined | 3 | 2 | 2 | 7 | 2.33 | change in another repo; the drift test lives here |

No option falls under 6.

## 2. Weights and lock point
Developer-tool column of the skill's table. The weights were written in this section BEFORE the score tables below were written (author's statement; no external timestamp exists, so this is not independent evidence). They are the same as in round 0; revision 1 changed no weight.

| Criterion | Weight | Why |
|---|---|---|
| DVF avg | 25% | default for developer tools |
| T1 Subtraction | 15% | default for developer tools |
| T2 Concept count | 20% | default for developer tools |
| T3 Progressive disclosure | 15% | default for developer tools |
| T4 Speed-as-Trust | 25% | start-up of a stdio server is on the user's path; a slow or failing start-up reads as a broken server |

## 3. Taste scores with the rubric level text

Rubric text, from `nw-taste-evaluation`:

| Score | T1 Subtraction | T2 Concept count | T3 Progressive disclosure | T4 Speed-as-Trust |
|---|---|---|---|---|
| 5 | Nothing can be removed without breaking the core value | Zero new concepts, maps to existing mental models | First interaction = one action; depth only on demand | Instant feedback; every action has immediate response |
| 4 | One minor element could be removed; core intact | One new concept, well-anchored to something familiar | First interaction = core flow; secondary features one step removed | Minor latency well-masked by progress indicators |
| 3 | Multiple removable elements, value unclear without them | Two new concepts, introduced sequentially | First interaction exposes 2-3 features; logical sequence | Noticeable latency but justified by clear payoff |
| 2 | Clearly bloated; several non-essential parts | Three or more concepts, some interdependent | First interaction requires choosing between multiple paths | Multiple wait points; no perceived control |
| 1 | Feature accumulation | Requires a new mental model | All capabilities exposed at once | Blocking operations; user cannot tell if it works |

Score and level fit, per option:

| Option | T1 | T2 | T3 | T4 |
|---|---|---|---|---|
| embedded-skill-list | 4: "One minor element could be removed; core intact" — the build step could be removed by reading the folder at start-up (option 2); everything else is the core | 4: "One new concept, well-anchored" — the served list is built from the existing `skills/` folder at build time | 4: "First interaction = core flow; secondary features one step removed" — the host lists names, reads files on demand (spec behaviour) | 5: "Instant feedback" — in memory, no file or network read |
| package-skills-folder | 4: "One minor element could be removed" — the operator-folder setting | 4: "One new concept" — a folder shipped next to the code | 4: same as above | 4: "Minor latency well-masked" — one small read at start-up |
| user-supplied-folder | 5: "Nothing can be removed without breaking the core value" — one setting and one loader call, nothing else | 3: "Two new concepts, introduced sequentially" — where to get the folder, how to point the server at it (and mount it for the container) | 2: "First interaction requires choosing between multiple paths" — the user must get a folder and set its path before the first skill appears | 4: "Minor latency" — one small read at start-up |
| fetch-from-release | 2: "Clearly bloated; several non-essential parts" — pin, download, unpack, cache, offline path, rate-limit handling exist only because of the fetch | 3: "Two new concepts" — the cache and the pinned tag | 4: same as above | 2: "Multiple wait points; no perceived control" — first start waits on the network and can fail |
| backend-held-skills | 2: "Clearly bloated" — second repo, API path, pass-through | 2: "Three or more concepts" — backend path, pass-through, two versions | 4: same as above | 3: "Noticeable latency but justified" — one extra call per connect |

## 4. Weighted matrix

| Option | name_origin | DVF avg | T1 | T2 | T3 | T4 | Weighted |
|---|---|---|---|---|---|---|---|
| embedded-skill-list | coined | 4.67 | 4 | 4 | 4 | 5 | 4.42 |
| package-skills-folder | coined | 4.33 | 4 | 4 | 4 | 4 | 4.08 |
| user-supplied-folder | coined | 3.00 | 5 | 3 | 2 | 4 | 3.40 |
| fetch-from-release | coined | 3.00 | 2 | 3 | 4 | 2 | 2.75 |
| backend-held-skills | coined | 2.33 | 2 | 2 | 4 | 3 | 2.63 |

Arithmetic (weights 0.25, 0.15, 0.20, 0.15, 0.25):
- embedded: 4.667x0.25 + 4x0.15 + 4x0.20 + 4x0.15 + 5x0.25 = 1.167+0.60+0.80+0.60+1.25 = 4.42
- folder: 4.333x0.25 + 0.60 + 0.80 + 0.60 + 4x0.25 = 1.083+0.60+0.80+0.60+1.00 = 4.08
- user-supplied: 3.0x0.25 + 5x0.15 + 3x0.20 + 2x0.15 + 4x0.25 = 0.75+0.75+0.60+0.30+1.00 = 3.40
- fetch: 0.75 + 0.30 + 0.60 + 0.60 + 0.50 = 2.75
- backend: 0.583 + 0.30 + 0.40 + 0.60 + 0.75 = 2.63

Ranking: 1 embedded-skill-list 4.42; 2 package-skills-folder 4.08; 3 user-supplied-folder 3.40; 4 fetch-from-release 2.75; 5 backend-held-skills 2.63.

## 5. Sensitivity (honest margin)
Base margin of first over second: 0.33 (4.42 against 4.08). The lead comes from T4 (+0.25) and DVF avg (+0.08); T1, T2 and T3 are equal.

| Change | embedded | folder | Margin |
|---|---|---|---|
| Base weights | 4.42 | 4.08 | 0.33 |
| DVF 35%, T4 15% (others as base) | 4.38 | 4.12 | 0.27 |
| DVF 30%, T1 20%, T2 20%, T3 20%, T4 10% | 4.30 | 4.10 | 0.20 |
| T4 0%, DVF 35%, T1 20%, T2 25%, T3 20% | 4.23 | 4.12 | 0.12 |
| F of embedded 3 instead of 5 (base weights) | 4.25 | 4.08 | 0.17 |
| F of embedded 2 | 4.17 | 4.08 | 0.08 |
| F of embedded 1 | 4.08 | 4.08 | 0.00 (tie) |

The order of the first two holds in every weight set tested, and in F sensitivity until it falls to a tie at F = 1 for the first option. It is a small margin, driven by one criterion (speed). Third to fifth place hold in every set tested. Not tested: a weight set that favours operator-added skills; that is not in the job or the requester's words.
