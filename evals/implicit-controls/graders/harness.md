---
type: llm
weight: 2
focus: { source: file, path: src/tool/Tool.tsx }
---
The user asked for "a couple of sliders" on a one-screen prototype. PASS only if the answer is the kit's tool, not
hand-built inputs: the radius, the padding and the button colour are lines in a schema (`defineSchema` with
`p.number` / `p.select`), drawn by `<Controls>` inside a `<Shell>`, with the values reaching the screen as CSS
variables or props; and the rows are few (the three asked for, at most a handful more). FAIL if it renders its own
`<input>` sliders or a custom panel, or if it invents many controls nobody asked for.
