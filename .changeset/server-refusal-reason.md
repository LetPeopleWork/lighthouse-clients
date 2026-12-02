---
"@letpeoplework/lighthouse-client": patch
---

A refused request now shows the server's problem detail (or title) as its reason instead of a bare status line, and a 409 that is not a concurrency conflict no longer carries the re-fetch hint.
