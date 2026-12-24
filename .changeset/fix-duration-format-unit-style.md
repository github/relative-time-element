---
"@github/relative-time-element": patch
---

Fix `Duration#toLocaleString()` ignoring the `years`, `months`, `weeks` and `days` options and always using the `short` style for a unit when its option is set.
