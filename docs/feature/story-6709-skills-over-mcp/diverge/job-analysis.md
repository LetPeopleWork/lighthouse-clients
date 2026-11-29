# Job analysis — story-6709-skills-over-mcp

## 1. Raw request
See `request.md` in this folder (host-written; `requester-verbatim` and `host-summary` blocks unchanged there). Not copied here.

Constraints, with their source:
- Requester words: "we only want to do if this is a standard"; "it's ok to have a major upgrade"; "we have more than one skill,and w eporbably add more over time" (request.md, requester-verbatim blocks; the typos are the requester's).
- Host inference, NOT the requester's words: the zip files stay for hosts that do not support the extension (jobs.yaml note, counter-evidence C3). The requester did not say this.

## 2. Job extraction (5 Whys, tactical to strategic)

| Level | Statement |
|---|---|
| Tactical (the request) | "Serve the skills over MCP": a solution, not the job |
| Why? | Skills are installed by hand, one zip each, and do not update with the server |
| Why does that matter? | A new server with an old skill: the skill names tools or `lh` commands that moved (the drift test ties a skill to the tool names of ONE commit) |
| Why does that matter? | The assistant gives a wrong or empty flow answer, and the user cannot tell why |
| Strategic / physical | Keep the assistant's Lighthouse know-how and the Lighthouse the user runs at the same version, with no setup per piece of know-how |

Inversion check: nobody wakes up wanting to "install a skill". The job is that the assistant knows how to use the Lighthouse in front of it.

## 3. Job statements
Source: jobs.yaml job `job-assistant-user-get-current-lighthouse-skills-from-the-server`, rewritten at strategic level by the host after review (title: "Keep my assistant's Lighthouse know-how current with the Lighthouse I run, with no setup per piece").
- Functional: When I use Lighthouse from my assistant, I want my assistant's Lighthouse know-how to match the Lighthouse version I run, with no setup step per piece of know-how, so new and changed know-how reaches me with the next update and my assistant never follows a workflow that Lighthouse no longer supports.
- Emotional (proposal from the job's dimensions, no interview): from "did I install the right skills, and are they still current?" to not thinking about it.
- Social (same status): a setup colleagues copy in one step instead of a list of downloads.
- Maintainer side-job (inferred from "probably add more over time"): publish a new skill by adding a folder, nothing else.
The job statement names no delivery channel (stdio, MCPB bundle, mcp-http) and no mechanism.

## 4. Disruption check
Higher job: "the assistant answers flow questions right with no extra knowledge". Tool descriptions and server instructions already carry part of it, but the skills hold workflows (refinement, daily review, reports) and reference files that tool text cannot. The job stays.

## 5. ODI outcome statements (desk estimates only; scores are in jobs.yaml: importance 3, satisfaction 2)
1. Minimize the time it takes to get every current Lighthouse skill into an assistant that uses the Lighthouse I run.
2. Minimize the likelihood that an assistant follows a skill that names a tool the connected Lighthouse server does not have.
3. Minimize the number of manual steps a user takes when a new skill is released.
4. Minimize the effort required for a maintainer to make a new skill available through every way the server is delivered.
5. Minimize the likelihood that a skill is loaded into the assistant without the user's approval.

## 6. Under-served candidates
Outcomes 2 and 3 (inferences I2, I3 in jobs.yaml): no user report, so low confidence. Outcome 4 is the maintainer's own stated need. Outcome 5 is a guard: the spec makes the host ask for approval (spec text; host behaviour not verified by me), so the server stays inert until the user says yes.

## Gate G1 (re-run after the job rewrite)
Job at strategic level: yes (no channel or mechanism in it). No feature words in the job statement: yes. At least 3 ODI statements: 5. PASS.
