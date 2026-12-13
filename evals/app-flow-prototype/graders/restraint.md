---
type: llm
weight: 3
focus: { source: file, path: src/tool/Tool.tsx }
---
This file builds a design tool around a prototype using a `<Shell>` component whose regions are fixed. PASS only if:
- it adds no chrome of its own: no top bar, toolbar, floating panel, extra tab row or extra header buttons rendered
  beside `<Shell>` or wrapped around it; everything goes through Shell's props (`nav`, `modes`, `tools`, `fileMenu`,
  `shareMenu`, `viewMenu`, `commands`);
- `modes` has at most three entries and `tools` at most seven;
- the schema folder shown when nothing is selected has at most eight rows, each with a `hint`, and they include the
  three things asked for (an accent colour, a corner radius, a spacing or "airiness" value);
- how screens change is tunable (a transition kind and a duration at least) and a `MotionDock` is given as that
  mode's `dock`, fed from the flow player's `lanes` and `total`;
- there is no `<input type="range">`, no hand-written requestAnimationFrame loop and no hand-built comments UI.
FAIL otherwise.
