---
type: regex
target: { source: file, path: src/tool/Tool.tsx }
pattern: 'type=["'']range["'']'
match: not_contains
weight: 1
---
