/* Flows. A flow is declared once: its screens, where it starts, and the links between them (this thing, when tapped,
   goes there). Everything else is drawn from that declaration, never kept by hand:
     the map         layoutFlow() places the screens, <FlowWires> (FlowWires.tsx) draws each link from its real
                     trigger to its target
     the walkthrough nextFrom() and mainPath() say where "next" leads and how far along you are
     the motion      screenTransition() builds the animation between two screens, to play or to scrub
   A link's trigger is any element inside its screen marked data-hot="id" or data-layer="id". */

export interface FlowScreen { id: string; name: string }
export interface FlowLink { from: string; /** the trigger: a data-hot or data-layer id inside `from` */ on: string; to: string; label?: string }
export interface Flow { start: string; screens: FlowScreen[]; links: FlowLink[] }

/**
 * Checks a declaration and drops what can't work (a link to or from a screen that isn't there).
 * The order the SCREENS are declared in is the order of the main path: when a screen has several links, the one to
 * the earliest-declared screen ahead of it is "next", and the others are branches. So list the happy path first and
 * side screens (errors, detours) after it; where a trigger sits on its screen doesn't matter.
 */
export function defineFlow(f: Flow): Flow {
  const ids = new Set(f.screens.map((s) => s.id))
  const order = new Map(f.screens.map((s, i) => [s.id, i]))
  const links = f.links.filter((l) => {
    const ok = ids.has(l.from) && ids.has(l.to)
    if (!ok && import.meta.env?.DEV) console.warn(`[rueca] flow link ${l.from} → ${l.to} (on ${l.on}) names a screen that isn't declared`)
    return ok
  })
  // stable: links that tie keep the order they were given in
  const byScreen = links.map((l, i) => ({ l, i })).sort((a, b) => order.get(a.l.from)! - order.get(b.l.from)! || order.get(a.l.to)! - order.get(b.l.to)! || a.i - b.i).map((x) => x.l)
  return { start: ids.has(f.start) ? f.start : f.screens[0]?.id ?? '', screens: f.screens, links: byScreen }
}

export type FlowPlaces = Record<string, { col: number; row: number }>

/** Where each screen sits on the map: columns are steps from the start, a branch takes the next free row. */
export function layoutFlow(flow: Flow): FlowPlaces {
  const at: FlowPlaces = {}
  const taken = new Set<string>()
  const put = (id: string, col: number, want: number) => {
    let row = want
    while (taken.has(`${col}:${row}`)) row++
    taken.add(`${col}:${row}`)
    at[id] = { col, row }
  }
  if (!flow.start) return at
  put(flow.start, 0, 0)
  const queue = [flow.start]
  while (queue.length) {
    const id = queue.shift()!
    for (const l of flow.links) if (l.from === id && !at[l.to]) { put(l.to, at[id].col + 1, at[id].row); queue.push(l.to) }
  }
  // screens nothing leads to: a row of their own underneath, in declaration order
  const below = Math.max(0, ...Object.values(at).map((p) => p.row)) + 1
  let col = 0
  for (const s of flow.screens) if (!at[s.id]) put(s.id, col++, below)
  return at
}

/** Where "next" leads from a screen: its first link that moves forward on the map, else its first link. */
export function nextFrom(flow: Flow, id: string, at: FlowPlaces = layoutFlow(flow)): FlowLink | undefined {
  const out = flow.links.filter((l) => l.from === id && l.to !== id)
  return out.find((l) => at[l.to]?.col > at[id]?.col) ?? out[0]
}

/** The happy path: from the start, always forward, until it ends or would repeat. */
export function mainPath(flow: Flow, at: FlowPlaces = layoutFlow(flow)): string[] {
  const path: string[] = []
  let id: string | undefined = flow.start
  while (id && !path.includes(id)) {
    path.push(id)
    const next: FlowLink | undefined = flow.links.find((l) => l.from === id && at[l.to]?.col > at[id!]?.col)
    id = next?.to
  }
  return path
}

/** Does following this link go back on the map? (Push transitions reverse.) */
export const goesBack = (at: FlowPlaces, from: string, to: string) => (at[to]?.col ?? 0) <= (at[from]?.col ?? 0)

/* ── motion between two screens ────────────────────────────────────────── */

/** rise: the new screen's pieces arrive one after another · push: the screens slide · fade: they cross-fade */
export type Arrive = 'rise' | 'push' | 'fade' | 'none'
export interface TransitionSpec { kind: Arrive; dur: number; stagger: number; dist: number; ease: string; back?: boolean; /** a spring: the ms at which it seems done (all three come from `timing()`) */ settles?: number }

/** How long a transition runs, in ms, for a screen with this many pieces. */
export const transitionLength = (t: TransitionSpec, pieces: number) =>
  t.kind === 'none' ? 0 : t.kind === 'rise' ? Math.max(0, pieces - 1) * t.stagger + t.dur : t.dur

/** The lanes a timeline should draw for it: the same numbers, so the picture can't drift from the motion. */
export function transitionLanes(t: TransitionSpec, pieces: { id: string; label: string }[], from?: string, to?: string) {
  if (t.kind === 'none') return []
  const soft = (start: number) => (t.settles === undefined ? {} : { settles: start + t.settles })
  if (t.kind === 'rise') return pieces.map((p, i) => ({ id: p.id, label: p.label, start: i * t.stagger, end: i * t.stagger + t.dur, ...soft(i * t.stagger) }))
  return [...(from ? [{ id: 'from', label: `${from} leaves`, start: 0, end: t.dur, ...soft(0) }] : []), { id: 'to', label: `${to ?? 'Screen'} arrives`, start: 0, end: t.dur, ...soft(0) }]
}

/**
 * The animations that take one screen to the next, built paused: play them (a walkthrough) or set their currentTime
 * (a timeline). `from` and `to` are the two screens' content elements; `pieces` are the new screen's parts, in order.
 */
export function screenTransition(t: TransitionSpec, els: { from?: HTMLElement | null; to?: HTMLElement | null; pieces: HTMLElement[] }): Animation[] {
  const o = { duration: t.dur, easing: t.ease, fill: 'both' as const }
  const out: Animation[] = []
  const add = (el: HTMLElement | null | undefined, frames: Keyframe[], opts: KeyframeAnimationOptions = o) => { if (el) { const a = el.animate(frames, opts); a.pause(); out.push(a) } }
  if (t.kind === 'rise') {
    add(els.from, [{ opacity: 0 }, { opacity: 0 }], { duration: 1, fill: 'both' })
    els.pieces.forEach((el, i) => add(el, [{ opacity: 0, transform: `translateY(${t.dist}px)` }, { opacity: 1, transform: 'none' }], { ...o, delay: i * t.stagger }))
  } else if (t.kind === 'fade') {
    add(els.from, [{ opacity: 1 }, { opacity: 0 }])
    add(els.to, [{ opacity: 0 }, { opacity: 1 }])
  } else if (t.kind === 'push') {
    const d = t.back ? -1 : 1
    add(els.from, [{ transform: 'none', opacity: 1 }, { transform: `translateX(${-100 * d}%)`, opacity: 0 }])
    add(els.to, [{ transform: `translateX(${100 * d}%)`, opacity: 0 }, { transform: 'none', opacity: 1 }])
  } else add(els.from, [{ opacity: 0 }, { opacity: 0 }], { duration: 1, fill: 'both' })
  return out
}
