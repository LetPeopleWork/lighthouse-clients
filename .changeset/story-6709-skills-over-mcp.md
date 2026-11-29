---
"@letpeoplework/lighthouse-mcp-core": minor
"@letpeoplework/lighthouse-mcp-stdio": minor
"@letpeoplework/lighthouse-mcp-http": minor
---

Move the MCP servers to version 2 of the MCP TypeScript SDK. Every tool answers as before. The MCP servers now need Node.js 20 or newer.

The MCP servers now serve the Lighthouse skills over the MCP Skills extension: an assistant whose host supports it lists the skills of the running server version and reads their files, with no skill to install by hand. The skills are built into the server; their evaluations are never served.

The skills are on by default; set `LIGHTHOUSE_SKILLS_ENABLED=false` to serve none, and the tools stay as they are.
