---
name: rueca
description: Build a prototype that someone can tune, walk through and comment on, instead of a static mock-up. Use for app and web screens, multi-screen flows and UI motion — when someone asks to prototype a screen or a flow, to tweak / tune / dial in how an interface looks or moves, to compare options, to share a prototype with a client for review, or to leave feedback on a prototype for you to act on. Also use unasked when you would otherwise hand-add sliders, a replay button, a screen switcher or a comments box to a prototype. Not for shipped features (settings pages, dashboards, a slider in a live product), shaders, 3D or generative art, tests, CLIs or backends.
license: MIT
---

# Rueca

A prototype is two things: **the artifact** (the screens, the motion) and **the tool around it** that lets a
person feel it, change it and say what's wrong. You build the artifact and declare what can change. The kit
draws the tool.

The tool is always the same shell. Its shape is fixed by the component, so don't design it:

```
┌ where ─────────┬──────────── canvas ────────────┬ what ───────────┐
│ Name ▾         │                                │ agent  ▶  Share │
│ Screens        │        the artifact            │ Tweak│Motion│Notes  ← the only mode switch
│ Pieces         │                                │ rows for the    │
│ Versions  ☆ ▦  │        [ select  comment  ⌘K ] │ selection       │
└────────────────┴─ timeline, in Motion only ─────┴─────────────────┘
```

Left is where you are, and the versions worth keeping. Right is what you can change about the selection, or about
the screen when nothing is selected. There is no top bar. `▶` closes both columns: that is what a client sees.

## Steps

**1. Install the kit** (once per project; React 19, any bundler; Tailwind is not needed). Do these in order: the
installer hangs or writes to the wrong place if the first two are missing.

1. The `@` → `src` alias, in three places: `"paths": { "@/*": ["./src/*"] }` under `compilerOptions` in **both**
   `tsconfig.json` and `tsconfig.app.json`, and
   `resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } }` in `vite.config.ts`.
2. A `components.json` at the project root. If there is none, write this one. Never run `shadcn init` in an
   existing app: it rewrites the app's CSS.
   ```json
   { "$schema": "https://ui.shadcn.com/schema.json", "style": "new-york", "rsc": false, "tsx": true,
     "tailwind": { "config": "", "css": "src/index.css", "baseColor": "neutral", "cssVariables": true },
     "iconLibrary": "lucide",
     "aliases": { "components": "@/components", "utils": "@/lib/utils", "ui": "@/components/ui", "lib": "@/lib", "hooks": "@/hooks" } }
   ```
3. Then:
   ```bash
   npx shadcn@latest add https://rueca.dev/r/shell.json https://rueca.dev/r/notes-server.json -y
   ```

It lands in `src/components/studio/` and `rueca/notes-server/`. Import everything from
`@/components/studio/shell`; the shell brings its own styles and fonts, so there is no stylesheet to import (a
`theme.css` arrives alongside and is not used: leave it). The kit is vendored source: add `src/components/studio`
to the linter's ignores and don't edit it. Can't run commands? Write the tool anyway and put these three steps
first in your handoff.

**2. Copy the starter** from this skill's `assets/starter/` into `src/tool/`: `Tool.tsx` (the tool), `flow.ts`
(the flow's declaration), `screens.tsx` and `screens.css` (the artifact). It is a complete working tool for a
three-screen flow. Change it; don't start from an empty file.

- A new project: render `<Tool />` from `main.tsx`, delete the template's own `App.*` and the rules in its
  `index.css` (they centre and pad `#root`), and give the page its height:
  `html, body, #root { height: 100%; margin: 0 }`.
- An existing app: give the tool its own page (`tool.html` + `src/tool/main.tsx`) so the app's layout, styles
  and routes stay untouched. Next.js: a `'use client'` page that loads it with `dynamic(…, { ssr: false })`,
  because the tool reads the URL and saved values on load.

**3. Replace the artifact** (`screens.tsx`, `screens.css`) with the real screens, and `flow.ts` with their list.
The artifact must know nothing about the tool. These markers connect them:

| On your element | Meaning |
|---|---|
| CSS variables on the wrapper | The look. One variable per control (`--accent`, `--radius`). The tool sets them; the styles read them. |
| `data-layer="screen.piece"` | A piece someone can select, tune or comment on. Every meaningful block gets one. Pieces may nest (one slot inside a grid of times): a click picks the innermost. |
| `data-go="screen"` | Tapping it leads to that screen. It goes on the **same element** as that trigger's `data-layer`, and that id is the link's `on`. Any element can be a trigger, not only a button. |
| `data-flow-body` | The part of a screen that moves in a transition: the content, not the device frame. |
| `data-pieces` | Only when the person should arrange things by hand (a poster, a card, a slide): the element those pieces are positioned in. Moving, adding and stacking come from `usePieces`; see `references/shell.md`. |

Style it as if the tool weren't there: the tool resets nothing inside the artifact, so set `box-sizing`, the font and
the colours on your own wrapper, and name your variables freely (the tool's own all start `--rk-`).

**A web page or a site** goes in a `<PageFrame>` instead of a device frame, and is laid out for a phone as well as a
laptop. Read "Web pages" in `references/shell.md` before you write its styles: its breakpoints are
`@container page (…)`, never `@media`.

Use real content: real names, prices, sentences of real length. A prototype is judged on its content.

**4. Declare what can change**, in the schema in `Tool.tsx`. One line per control, each with a `hint` that says
what it does in plain words. The kit picks the control from the line:

| You write | The person gets |
|---|---|
| `p.number(16, { min, max, step, unit })` | A row that is the slider: drag anywhere, click to snap, type, arrow keys, double-click to reset |
| `p.select(v, options)` | Up to three options: segments. More: a menu. An option is a string or `{ value, label?, hint?, swatch? }`; give every option a `swatch` and they become colour dots, named by `label` |
| `p.boolean(false)` | A switch |
| `p.text('…')` | A field |
| `p.motion({ duration: 360, curve: [0.4, 0, 0.2, 1] })` or `p.motion({ duration: 480, bounce: 0.45 })` | How something moves: four starting points, a graph with handles to drag, and the same move as a curve, a spring or its physics. Play it with `timing(v.key)`. It belongs in Motion, one to a panel |
| `when: (v) => …` on a line | The row exists only while that is true |
| `sizes: { phone: 55 }` on a line | On a web page: its own value on a phone (`references/shell.md`, "Web pages") |

Keep it small. A panel shows **at most eight rows** at rest, in at most three sections. Offer what the person will
actually weigh (the two radii in question, the three accent candidates), not every value in the stylesheet. A
value you can't imagine them changing is not a control.

- Nothing selected → the rows that set the look of every screen (`folders={['look']}`).
- A piece selected → that piece's own rows, from `useItemParams` (the starter's `pieceSchema`).
- State that belongs in the link but is never a row (current screen, per-piece overrides) → `p.data` in a folder
  you don't list.

**5. Declare the flow once.** In the starter it lives in `SCREENS`: each screen, its pieces, and where its buttons
lead (`go`), in `flow.ts`. `defineFlow` reads that, and the map (`F`), the walkthrough in the present view and the
Motion tab's timeline are all drawn from it. Never keep a second list of screens or draw arrows by hand.

**List the screens in the order of the main path, and side screens (an error, a detour) after it.** A branch is a
second `data-go` on the same screen: the link to the earlier-listed screen ahead is "next", the other is the branch,
wherever the two triggers sit on the screen.

**6. Say what a version holds.** The left column ends in Versions. `S` stars the state on the canvas as a pick,
`B` puts every version side by side with a star on each, and the starred ones come to you as files (next step).
Two lists in `Tool.tsx` set it up:

- `VERSION`: the schema keys a version holds. List the values someone would choose between: the look, and each
  piece's own changes. Leave out the current screen, the device frame and anything else that is about viewing.
  Those stay as they are when a version is opened. A pick still remembers the screen it was starred on, and the
  playhead when it was starred in Motion: a click on it in the list goes back there.
- `OPTIONS`: when the request is for directions to compare ("three takes on this", "a calmer one and a bolder
  one"), build them here, not as copies of the screens: `{ name: 'Calm', values: { accent: '#2d6bff', radius: 8 } }`.
  Each is the defaults with those values over them, and keeps what the person changes on it when they open another.
  Name each by its character, never "Option 1". When the
  directions differ in structure and not only in values, add a `p.select` for the structure, branch on it in the
  artifact, and set it in each option.

**7. Wire notes.** They are how the person tells you what to change without retyping it: they press `C`, click a
piece, write, and send the batch. In `vite.config.ts` (keep the `.ts`), and add `.rueca/` to `.gitignore`:

```ts
import { ruecaNotes } from './rueca/notes-server/vite.ts'
export default defineConfig({ plugins: [react(), ruecaNotes()] })
```

Notes arrive as files in `.rueca/notes/`. Reading and answering them is `references/notes.md`. Without the dev
server (a deployed copy, Next.js) the same button copies the batch as a prompt, and a client's comments travel
back in a link. You don't build any of that: `useNotes` does it.

**8. Check it by using it**, in the browser, before you say it works:

1. `npm run build` passes (the dev server doesn't type-check).
2. Every control changes the artifact, and at **both ends** of every slider each screen still fits its frame with
   nothing clipped or overlapping (narrow the range if it doesn't). `⌘Z` undoes it. A reload keeps the values. Share → Copy link, opened in a
   new tab, shows the same screen and values.
3. `F` shows every screen with a wire for every link. Select a button, change "Goes to": the map follows.
4. `▶` then tap through the flow: each trigger leads where the map says, with the transition from the Motion tab.
5. Share → Copy client link, opened in a new tab: no `Exit preview`, and `Esc` and `⌘K` do nothing. (To see your own
   way back, use `▶`.)
6. `C`, click a piece, write, Send to agent: a file appears in `.rueca/notes/` with that piece as its `target`.
7. Change a value and press `S`: "Pick A" appears under Versions. `B` shows every version of the current screen
   side by side, and no two look the same. Click another one, then `⌘Z`: you are back. Go to another screen and
   click Pick A in the list: it opens on the screen where you starred it.
8. A web page: press `1`, `2` and `3`, then drag its right edge from wide to narrow. At every width nothing overlaps,
   runs off the side or gets too small to read. A row that says "Phone" changes the phone and leaves the laptop alone.
9. No errors in the console, in the light and the dark interface (zoom menu, bottom right).

**9. Hand off** in a few lines: how to open it, the three or four things worth trying, how to keep a version
(`S`) and compare them (`B`), how to leave a note (`C`, click, write, Send), and how to share it (Share → Copy
client link). List what you did not run, each with its
command: `Not run: npm run build (told not to run anything)`.

## Rules

- **Never add chrome.** No top bar, no floating panel, no second row of tabs, no extra buttons in the columns'
  headers. If something has no home, it goes in the file menu, the share menu, the zoom menu or the palette
  (`commands`). `references/shell.md` says which.
- **An action has one home.** If it is in a menu, it is not also a button.
- **No dead controls.** A row, tool or menu item that does nothing yet is left out.
- **The artifact never imports the kit.** It reads variables and carries markers. Then it can be lifted out and
  shipped.
- **State lives in the schema**, never in `useState`, if it should survive a reload, travel in a link or be undone.
  `useState` is for what tab is open and what is selected.
- **Don't restyle the tool.** Its classes start with `rk-`; leave them alone. Your styles are the artifact's.
- **Three tabs at most**, and the dock holds seven tools at most. The types enforce the first. Respect the second.

## References

Read one only when you reach its row.

| File | Read when |
|---|---|
| `references/shell.md` | You need something the starter doesn't show: pieces to move, add and stack by hand, another menu item, a third kind of row, per-screen motion, a tool, what belongs where |
| `references/notes.md` | A line says notes or picks are waiting, the person says "check the notes" or "I starred some", or you are answering one |
| `references/figma.md` | The work starts from a Figma file, or the screens should end up in one |

`assets/starter/` is the tool to copy (four files). The full example with a branch, per-screen motion and a device frame is
[src/shells/checkout](https://github.com/rueca/rueca/tree/main/src/shells/checkout).
