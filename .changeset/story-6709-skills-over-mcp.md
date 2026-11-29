---
"@letpeoplework/lighthouse-mcp-core": minor
"@letpeoplework/lighthouse-mcp-stdio": minor
"@letpeoplework/lighthouse-mcp-http": minor
---

Move the MCP servers to version 2 of the MCP TypeScript SDK. Every tool keeps its name, description and input schema; the input schemas now declare JSON Schema 2020-12 instead of draft-07. The MCP servers now need Node.js 20 or newer, as Node.js 18 is end-of-life.

The MCP servers now serve the Lighthouse skills over the MCP Skills extension: an assistant whose host supports it lists the skills of the running server version and reads their files, with no skill to install by hand. The skills are built into the server; their evaluations are never served.

The skills are on by default; set `LIGHTHOUSE_SKILLS_ENABLED=false` to serve none, and the tools stay as they are. The setting applies to the stdio server, to the HTTP server (npm and container) and to the MCPB bundle, where it is a yes-or-no setting that is on by default.
