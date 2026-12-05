# Figma, in and out

Rueca builds no bridge of its own. These recipes use Figma's own connector (the Figma MCP server). Check which of
its tools this session has before promising anything: they differ by client and by plan. If the tool a recipe
needs is missing, say so and offer the fallback; don't fake a result with screenshots.

Reads are counted (roughly 200 a day on a paid Full or Dev seat, 20 a month on a View seat). Fetch once, save to
disk, never loop. Writes are not counted.

## 1. A Figma frame becomes the prototype

Needs: a frame link that includes `node-id`.

1. `get_metadata` on the frame: a light outline. Pick the nodes you need.
2. `get_design_context` on each: reference code, a screenshot and asset URLs. Save all three under
   `design/figma/<node>/`.
3. `get_variable_defs` on the frame: map each variable to a CSS variable in the artifact. These are your first
   candidates for controls. List any with no match and ask; don't invent a token.
4. If the frame animates, `get_motion_context`: durations and curves go in the schema's Motion folder.
5. Build the screens from the saved files. The reference code is a guide; write the artifact the way step 3 of
   SKILL.md says (variables, `data-layer`, `data-go`).
6. Compare at the frame's size against the saved screenshot and list the differences. Something in the build that
   isn't in the screenshot was probably a hidden layer: remove it.
7. In the handoff, say where the build departs from the design and why.

## 2. The prototype's screens go into a Figma file

Needs: the prototype running locally, and edit access to the file. Use the first capture route this session has:

1. `generate_figma_design`, or the `/prototype-to-figma` skill: captures the live page as editable layers.
2. `html_to_figma`: plain layers, no components or variables.
3. `send_code_to_figma`: a live code layer, not editable shapes. Say which you used.

Then:

1. List the states to send: each screen of the flow, and each state that matters. A capture is one rendered
   moment, so an open menu or a pressed button needs its own.
2. Put the prototype in each state with its link (Share → Copy link gives one per screen and set of values), in
   the present view so no tool chrome is captured, and capture.
3. Name each frame `<flow> / <step> – <state>` and lay them out left to right in flow order.
4. Put the prototype's link for that state in each frame's description, so the file points back at the live thing.
5. Tell the person what to expect: text and layers are editable, spacing may need tidying, nothing is bound to
   variables, and interactions and motion do not come across.

## 3. The flow as a diagram

`generate_diagram` takes Mermaid and writes a FigJam board. Derive it from the flow declaration, never by hand:

```ts
const mermaid = ['flowchart LR', ...flow.links.map((l) => `  ${l.from} -->|${l.label ?? ''}| ${l.to}`)].join('\n')
```

It is the most dependable write of the three: no browser, no capture.

## Tokens

Keep one source of truth in the repo (a DTCG `tokens.json` the artifact's CSS variables are generated from).
Pushing to Figma needs `use_figma` (Professional plan or above, edit access): one collection at a time, then
`get_variable_defs` to compare names and counts. Without it, the person imports the JSON in Figma's variables
panel. Either way it is a re-run, not a sync: say when it was last run.
