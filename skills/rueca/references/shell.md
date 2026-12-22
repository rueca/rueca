# The shell: what goes where

Everything imports from `@/components/studio/shell`. The starter uses all of it; this page is for the cases it
doesn't show.

## Where a thing belongs

Ask in this order. The first yes is its home, and it has no second one.

| Is it… | It goes in | How |
|---|---|---|
| a place to go (a screen, a state, a section) | the left column | `<NavSection>` + `<NavItem>` in `nav` |
| a piece they can move and restack | the left column, front one first | `usePieces`, `<PieceList>` |
| a version worth keeping, or options to compare | the left column's last section; side by side on the canvas | `usePicks`, `<PickList>`, `<PickBoard>` |
| a value of the selected piece, or of the screen | the right column, Tweak | a line in a schema, drawn by `<Controls>` |
| about how things move | the right column, Motion; its timeline docks below | a schema line; `dock: <MotionDock>` on that mode |
| feedback | the right column, Notes | `useNotes` gives the panel |
| a way to point at the canvas | the dock | `tools` (seven at most, each with a `hotkey`) |
| about sending the work to someone | the Share menu | `shareMenu` |
| about the file (undo, reset, import) | the menu behind the name | `fileMenu` |
| about how the canvas is viewed (the map, a grid) | the zoom menu, bottom right | `viewMenu` |
| the size a web page is seen at | the top of the same menu | `usePage`; you add nothing |
| anything else, and everything above again | the palette, `⌘K` | `commands` |

If it fits none, it probably doesn't belong in the tool. Don't invent a region for it.

Tests the finished tool should pass:

- At rest, the only thing floating over the canvas is the dock.
- With nothing selected, the right column shows the screen's own rows, never an empty panel and never view settings.
- A menu opens no further menu. One level.
- No action appears twice on screen.
- Share is the only filled button. In the present view it is "Send N comments" instead.
- Every icon-only button has a label (the kit's `IconButton` takes one) and every row a `hint`.

## Shell props the starter doesn't use

```tsx
<Shell
  selected={id}            // a data-layer id: the shell outlines it; the artifact needn't know about selection
  presence={…}             // beside ▶ and Share: who is here. <Presence agentBusy /> draws the agent
  locked                   // opened from a client link, or on a phone: no way out of the present view, and the tool's
                           // own keys (undo, S, ⌘K) are off, whoever bound them. Pass useClientMode's `forced`
  onEscape={() => handled} // Esc, after the shell's own steps: clear your selection, return true if you did
/>
```

A mode is `{ id, label, badge?, panel, dock? }`. `dock` shows under the canvas only while that mode is on.
Switching modes swaps what is inside a region; it never adds or moves one.

`shellToast('Link copied')` raises the one-line message above the dock. Use it for the result of an action, in
the person's words.

## Rows beyond the starter

`<Controls params folders also reset />` draws schema folders as sections. `reset={false}` leaves the reset off the
sections, for a store whose defaults mean nothing to the person (one item of a list). `also={(key, value) => ({ other: … })}` sets
a second value with the first (a preset that also moves a duration). In a Motion panel pass `clock`: every change then
plays the motion, and a dot rides its graph.

When a row isn't a schema line (it edits one entry of a map, like "how this screen arrives"), use the row
components directly inside a `<Section title changed onReset>`:

| Component | For |
|---|---|
| `SliderRow` | a number; with `min` and `max` it is a slider, without it scrubs by `step` |
| `SegRow` | two or three choices; `bare` gives four the whole row when the section title already names them |
| `SelectRow` | more choices: the platform's own menu |
| `SwatchRow` | choices that are colours |
| `TilesRow` | choices worth a picture and a line each (motion feels): give options an `icon` and a `hint` |
| `ToggleRow`, `TextRow`, `ColorRow` | a switch, a field, a free colour |
| `MotionRow` | how something moves: `value`, `onChange(motion, final)`, `clock`. `MotionGraph` is its picture alone |

Each takes `label`, `hint`, `changed`, `value`, `onChange`; rows you drag also take `onCommit` (call the store's
`commit` there, so a drag is one undo step).

Other schema kinds (`p.gradient`, `p.vec2` …) have no row in this kit yet: offer named choices with `p.select`. For
motion use `p.motion`, not `p.spring` or `p.curve`, which have no row here either.

## Rows for the selected piece

```tsx
const item = useItemParams(params, 'over', selected, (id) => schemaFor(id), (id) => nameOf(id))
{item && <Controls params={item} />}
```

`'over'` is a `p.data<Record<string, …>>({})` in the main schema. Only what differs from the piece's own defaults
is stored there, so "changed" means changed from how it was built, and one undo covers a whole drag. Build
`schemaFor(id)` with that piece's real values as defaults.

## Pieces to move, add and stack

For work someone arranges by hand: a poster, a card, a slide. Not for a layout the browser flows (a form, a page of
sections), where dragging a piece would mean nothing in the code.

```tsx
const START = [{ id: 'disc', name: 'Disc', x: 150, y: 120, size: 420 }, …]     // back to front

doc: folder('Document', { over: p.data<PieceChanges>({}), pieces: p.data<PieceEdits>({}) })   // in the schema

const pieces = usePieces(params, {
  declared: START, client, tool, onTool: setTool, selected: sel,
  onSelect: (id) => { setSel(id); if (id) { picks.setBoard(false); setMode('tweak') } },
  add: { text: (at) => ({ name: 'Text', kind: 'text', words: 'New words', size: 48, ...at }) },   // by dock tool id
})
const item = useItemParams(params, 'over', pieces.piece?.id ?? null, (id) => pieceSchema(pieces.base(id)!), pieces.nameOf)

nav:       <NavSection title="Pieces" grow><PieceList pieces={pieces} icon={…} label={…} /></NavSection>
tools:     { id: 'text', label: 'Add words', icon: …, hotkey: 't' }             // the first tool keeps the id 'select'
selected:  pieces.piece?.id ?? null
commands:  [...pieces.commands, …]
canvas:    <FlowStage hand={pieces.hand} …>{() => <Poster pieces={pieces.list} />}</FlowStage>
board:     render={(x) => <Poster pieces={pieces.from(x)} />}
clicks:    if (notes.click(e, at) || pieces.click(e) || client) return
```

- In the artifact, `data-pieces` goes on the element the pieces are positioned in, and each piece carries its
  `data-layer` on the element with its `left` and `top`. Draw them in the order given: the last one is in front.
- The person drags a piece or nudges it with the arrow keys (Shift: ten at a time). Shift while dragging keeps it on
  one axis, Esc puts it back. They drag a row of the list, or press `[` and `]`, to change what sits in front.
  `⌘D` duplicates, Delete deletes. Each is one undo step. Don't bind those keys to anything else.
- A piece whose rows start with a text field opens with that field ready to type in.
- Give each piece `x` and `y` rows, so a place can be typed as well as dragged, and leave `min` and `max` off them.
- Put `over` and `pieces` in `VERSION`: they are what differs between two arrangements.
- `declared` stays the source: add, rename or move a piece there and it shows up in documents already edited. To keep
  an arrangement the person settled on, write its `over` and `pieces` values into `declared`.

## Versions and picks

```tsx
const picks = usePicks(params, {
  keys: VERSION, options: OPTIONS,
  where: ['screen'],                                        // kept with a pick, never compared
  playhead: mode === 'motion' ? clock : null,               // a pick starred in Motion keeps the playhead
  onOpen: (pick) => { if (pick.t !== undefined) setMode('motion') },
})
nav:     <NavSection title="Versions" actions={<PickActions picks={picks} />}><PickList picks={picks} /></NavSection>
canvas:  {picks.board ? <PickBoard picks={picks} render={(values) => <Artifact values={values} />} /> : <FlowStage … />}
```

- A version is a complete set of the values named in `keys` (or every value in the share link, minus `except`).
  An option is one you declare; a pick is one the person starred. Options stay in the list unstarred; a pick
  exists while it is starred.
- An option keeps what the person changes on it when they open another one, and in every link, so a client sees each
  direction as it was left. That needs `tuned: p.data<Tunings>({})` in the schema (the starter has it); the kit reads
  and writes it, so never put it in `VERSION` or set it yourself. A changed option gets a reset in its row. `S` on one
  keeps a copy as a pick.
- Change an option in `OPTIONS` and the open tool follows: your new value shows wherever the person hadn't changed the
  old one, and their own changes stay on top.
- `S` stars the state on the canvas ("Pick A", "Pick B"), or toggles the star of the version it already is. A
  click on a row opens that version as one undo step and leaves every other value alone.
- A pick also keeps where it was starred: the `where` keys (the current screen), and the playhead when `playhead`
  was given at the time. A click on its row goes back there in the same undo step, then calls `onOpen`, which
  opens Motion when the pick has a playhead (`pick.t`). The board leaves you on your screen.
- `B` flips `picks.board`. `<PickBoard>` calls `render` once per version with the canvas's values and that
  version's over them, so draw the artifact from the values you are given, not from the store. When the canvas
  matches no version it gets a first tile, "Now", which can be starred there.
- The board and the flow map both take the canvas: show one at a time, and neither in the present view (the
  starter does this).
- `picks.version()` is the version the canvas is on, `{ name, tuned? }`. To let a client step through the directions
  instead of a flow, give them the stepper:
  ```tsx
  const at = OPTIONS.findIndex((o) => o.name === picks.version()?.name)
  const go = (i: number) => (OPTIONS[i] ? () => picks.open(OPTIONS[i].name) : undefined)
  clientNav={client ? { label: `${OPTIONS[at]?.name} ${at + 1}/${OPTIONS.length}`, onNext: go(at + 1), onPrev: go(at - 1) } : undefined}
  ```
- Give `picks` to `useNotes`. A comment then says which direction it was written on, its pin shows only there, and
  opening it goes there. Keep a piece's `data-layer` id the same in every direction.
- Starred versions go to the agent from the button under the list. `picks.copy` copies every starred one as a
  prompt: offer it in `commands`. `picks.count` is how many are starred.
- A tool with nothing to compare side by side passes `board: false` and leaves `<PickBoard>` out.

## Flows and motion

```tsx
const flow = defineFlow({ start, screens: [{ id, name }], links: [{ from, on, to, label }] })
const places = layoutFlow(flow)
const player = useFlowPlayer({ flow, places, stage, screen, onScreen, clock, preview, arrive, pieces })
<FlowStage ref={stage} flow={flow} places={places} current={screen} ghost={player.ghost} map={showMap}>
  {(s) => <Screen id={s.id} />}
</FlowStage>
```

- `links[].on` is the `data-layer` id of the trigger inside its screen, the same element that carries `data-go`.
  The map's wire leaves from that element.
- Screens are declared in the order of the main path. `defineFlow` sorts each screen's links by that order, so the
  first one ahead is "next" (the stepper, the map's main row) and the rest are branches.
- `arrive(to)` returns `{ kind, dur, stagger, dist, ease }` for a screen. `kind` is `'rise'` (its pieces arrive
  one after another), `'push'` (screens slide, and slide back on the way back), `'fade'` or `'none'`. Return
  different values per screen to give each its own (the checkout example keeps a map of screen → kind).
- Get `dur` and `ease` from a `p.motion` line, never by hand:
  `arrive: (to) => ({ kind, stagger: v.stagger, dist: 16, ...timing(v.feel) })`. A spring runs longer than its
  `duration`, because it still settles; `timing` gives the whole length, and the timeline draws the settling lighter.
- A spring goes past the end before it lands. With `'push'` the sliding screen then uncovers what is behind it, so put
  the background on the frame, not on the `data-flow-body` element.
- `pieces(screen)` lists a screen's `data-layer` ids in the order they should rise.
- `preview` holds the current screen's arrival on `clock` so the Motion tab can scrub it. Give
  `player.lanes` and `player.total` to `<MotionDock>`: the timeline is drawn from the same numbers that animate.
- In the present view: `player.tap(e)` follows the trigger under a click, or flashes every trigger when the click
  leads nowhere. `player.next`, `player.back` and `player.place` ("2 / 4") feed `clientNav`.

A prototype with one screen and no flow still uses `FlowStage` with a single screen and no links; leave out the
map toggle and `clientNav`.

## Web pages

A page is shown in a frame that stands in for the browser window: a laptop, a tablet, a phone, or any width in between.

```tsx
doc: folder('Document', { width: p.page(), … })                     // in the schema; p.page(390) starts on a phone
const page = usePage(params, { client })                            // after useClientMode
const notes = useNotes(params, { page, picks, … })
<Shell page={page} …>
  {picks.board && !client
    ? <PickBoard picks={picks} render={(x) => <PageFrame page={page}><Home {...page.at(x)} /></PageFrame>} />
    : <FlowStage …>{(s) => <PageFrame page={page}><Screen id={s.id} {...page.at(v)} /></PageFrame>}</FlowStage>}
</Shell>
```

Write the page as a page, with the frame in the window's place:

| A site has | Here |
|---|---|
| `@media (max-width: 640px)` | `@container page (max-width: 640px)` |
| `100vw`, `100vh`, `100dvh` | `100cqw`, `100cqh` |
| a background on `body` | the background on your wrapper, with `min-height: 100cqh` |
| `position: fixed`, `sticky` | the same: they hold to the frame |

`@media` and `vw` answer the browser window, so on the canvas they show the wrong layout. The console names the first
rule that does this. In Tailwind 4 use container variants (`@max-[640px]/page:`), not `md:`. To ship the page, put
`container: page / inline-size` on `body` and keep the styles as they are.

- The person picks a size in the zoom menu or with `1` `2` `3`, and drags the page's right edge to any other. Don't bind
  those keys. Don't add a row, a tab or a button for the size.
- The size is where they are looking, not part of the design. Undo, reset and versions leave it alone, so it is never in
  `VERSION`. A link and a note carry it, and the board shows every version at it.
- On a client's own phone or tablet there is no frame: the page fills the screen at its real size, and their comments say
  "Phone" (a comment made at the page's starting size names none). On a laptop they get a Phone button beside Comment.
- **A value that should differ by size gets `sizes`** (number, select or boolean):
  `size: p.number(84, { min: 36, max: 120, unit: 'px', sizes: { tablet: 92, phone: 55 } })`, or `sizes: true` when each
  starts out the same as the laptop's. Seen on a phone the row reads "Size Phone" and changes only the phone; a size with
  no value of its own follows the main one. Give it to what depends on the room: type sizes, spacing, columns, how much of
  a picture shows, whether something shows at all. Not to colours, weights or words. Don't also scale that value in the
  styles, or the row's number stops being true.
- `page.at(v)` is the values as they are at the size on screen, under their plain names. Give the artifact that, on the
  canvas and on the board, never `v` itself.
- One size's value is kept beside the main one as `size@phone`. Use that name in a direction
  (`values: { size: 108, 'size@phone': 71 }`). `VERSION` needs only `size`.
- A piece's own rows (`useItemParams`) work the same. Tell `at` what each piece starts with, so one tuned on the laptop
  keeps its phone size: `const BUILT = { over: Object.fromEntries(ids.map((id) => [id, defaultsOf(pieceSchema(id))])) }`,
  then `page.at(v, BUILT)`. Type the changes with `PerSize<…>`.
- A phone's layout goes up to 640 px and a tablet's to 1000. If the page's styles break elsewhere, say so in the schema,
  or the rows and the layout disagree: `p.page(1280, { phone: 767, tablet: 1023 })`.
- To ship it, the main value goes in the base style and each size's in its `@container page` rule.
- Several pages are a flow like any other: one `PageFrame` per screen. A page reached by a link opens at its top.
- A page may be as long as it needs; it scrolls in its frame. Give each section a `data-layer`: choosing it in the left
  column scrolls to it.

## Motion that isn't a screen change

A component that animates itself (a button press, a menu opening, a loading state): give it a `p.motion` line and hand
the artifact plain CSS:

```tsx
const t = timing(v.press)
<div className="app" style={{ '--press': `${t.dur}ms ${t.ease}` }}>   // styles: transition: transform var(--press)
```

For anything drawn by hand, `motionAt(v.press, ms)` is where it is: 0 to 1, and past 1 on a bounce. `presets: { Tap: { duration: 160, bounce: 0.3 } }` replaces the four starting points
with your own; `{}` leaves them out.

To let the person replay it, add a `key` that changes
(`<Menu key={replay} />`) and a "Replay" command plus a hotkey (`R`). Add a Motion tab timeline only when you can
drive the animation from `clock` (the Web Animations API with `pause()` and `currentTime`, as `screenTransition`
does); a timeline that doesn't scrub the real thing is worse than none.

## Not in this kit yet

Say so in the handoff instead of improvising:

- Dragging or stretching the timeline's bars. They show the motion; the panel changes it.
- Resizing or turning a piece by hand, and snapping to a grid or to other pieces. Give it size and turn rows.
- Two sizes of a web page side by side.
- Pan and zoom on the canvas. The artifact is fitted to the space; a very large flow map gets small.
- Wrapping a page that isn't built from React components in the project (another framework, a live site).
- Export to image or video.
