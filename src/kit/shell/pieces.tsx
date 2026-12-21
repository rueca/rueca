/* Pieces a person can move, add and restack: a poster, a card, a slide, a sticker sheet.

     const pieces = usePieces(params, { declared: START, add: { text: (at) => ({ name: 'Text', …at, … }) }, selected, onSelect, tool, onTool, client })
     nav:      <NavSection title="Pieces" grow><PieceList pieces={pieces} /></NavSection>
     canvas:   <FlowStage hand={pieces.hand} …>{() => <Poster pieces={pieces.list} />}</FlowStage>
     clicks:   onCanvasClick={(e, at) => { if (notes.click(e, at) || pieces.click(e)) return; … }}

   Two markers on the artifact, which still knows nothing about the tool:
     data-pieces        the element the pieces are positioned in (x and y are its pixels)
     data-layer="id"    each piece, on the element that carries its left and top

   Moving: drag it, or the arrow keys (Shift: ten at a time). Shift while dragging keeps it on one axis, Esc puts it
   back. Adding: a dock tool whose id is a key of `add`, then a click on the artwork. Stacking: drag a row of the list,
   or [ and ]. Every one is a single undo step, and all of it lives in two `p.data` values, so it is in the share link,
   the versions and a note's snapshot like any other value. */
import { useEffect, useMemo, useRef, type HTMLAttributes, type MouseEvent, type PointerEvent, type ReactNode } from 'react'
import { useStore } from 'zustand'
import type { AnyParams } from '../core/params'
import { useHotkeys } from '../core/hotkeys'
import { changePiece, listPieces, nextId, nextName, orderOf, pruneEdits, readEdits, restack, type PieceBase, type PieceChanges, type PieceEdits } from './piece-list'
import { NUDGE_RUN_MS } from './rows'
import { shellToast, type ShellCommand } from './Shell'

/** what <FlowStage hand> spreads on the stage */
export type PieceHand = Pick<HTMLAttributes<HTMLElement>, 'onPointerDown' | 'onPointerMove' | 'onPointerUp' | 'onPointerCancel' | 'onDragStart'> & { 'data-placing'?: true }

export interface PiecesOptions<P extends PieceBase> {
  /** the pieces the artwork starts with, back to front */
  declared: P[]
  /** what each adding tool makes, by the tool's id in the dock. `at` is where they clicked, in the artwork's pixels */
  add?: Record<string, (at: { x: number; y: number }) => Omit<P, 'id'>>
  selected: string | null
  onSelect: (id: string | null) => void
  tool: string
  onTool: (id: string) => void
  /** the client's view: look, don't touch */
  client?: boolean
  /** the `p.data` keys this reads and writes */
  over?: string
  edits?: string
}

/** a press has to travel this far to be a drag, so a click never nudges */
const SLOP = 4
/** how much of a piece always stays on the artwork, so it can't be lost off an edge */
const KEEP = 16

export function usePieces<P extends PieceBase>(params: AnyParams, o: PiecesOptions<P>) {
  const OVER = o.over ?? 'over', EDITS = o.edits ?? 'pieces'
  const over = useStore(params, (s) => (s.values as Record<string, unknown>)[OVER]) as PieceChanges
  const edits = useStore(params, (s) => (s.values as Record<string, unknown>)[EDITS]) as PieceEdits
  const list = useMemo(() => listPieces(o.declared, over, edits), [o.declared, over, edits])
  const piece = list.find((q) => q.id === o.selected) ?? null

  /* always the store's own values, not this render's: a drag writes many times between two renders */
  const now = () => { const v = params.values() as Record<string, unknown>; return { over: (v[OVER] ?? {}) as PieceChanges, edits: readEdits(v[EDITS]), order: orderOf(o.declared, v[EDITS] as PieceEdits) } }
  const base = (id: string) => (o.declared.find((q) => q.id === id) ?? now().edits.added[id]) as P | undefined
  const at = (id: string) => { const b = base(id); return b && ({ ...b, ...now().over[id] } as P) }
  const nameOf = (id: string) => at(id)?.name ?? id
  const write = (next: { over?: PieceChanges; edits?: PieceEdits }, how: { commit?: boolean; label?: string }) =>
    params.patch({ ...(next.over ? { [OVER]: next.over } : {}), ...(next.edits ? { [EDITS]: pruneEdits(o.declared, next.edits) } : {}) }, how)

  /* arrow keys: every press shows at once, and a run of them is one undo step (as in the rows) */
  const run = useRef({ timer: 0, end: () => {} })
  const endRun = () => run.current.end()
  useEffect(() => {
    const end = () => run.current.end()
    window.addEventListener('pagehide', end, true) // before the store saves, so the last nudge survives a reload
    return () => { window.removeEventListener('pagehide', end, true); end() }
  }, [])

  const sheetOf = (el: Element | null | undefined) => el?.closest<HTMLElement>('[data-pieces]') ?? null
  /** how far a piece may go: anywhere, as long as some of it stays on the artwork */
  const bounds = (id: string, el?: HTMLElement | null) => {
    const node = el ?? document.querySelector<HTMLElement>(`.rk-scr[data-current] [data-pieces] [data-layer="${CSS.escape(id)}"]`)
    const sheet = sheetOf(node), q = at(id)
    if (!node || !sheet || !q || !node.offsetWidth) return { x: (n: number) => n, y: (n: number) => n }
    const span = (size: number, room: number, from: number) => { const keep = Math.min(KEEP, size / 2), lo = Math.min(from, keep - size), hi = Math.max(from, room - keep); return (n: number) => Math.min(hi, Math.max(lo, n)) }
    return { x: span(node.offsetWidth, sheet.clientWidth, q.x), y: span(node.offsetHeight, sheet.clientHeight, q.y) }
  }
  const place = (id: string, x: number, y: number, how: { commit?: boolean; label?: string }) => { const b = base(id); if (b) write({ over: changePiece(now().over, b, { x: Math.round(x), y: Math.round(y) }) }, how) }

  const move = (id: string, x: number, y: number) => { endRun(); const b = bounds(id); place(id, b.x(x), b.y(y), { label: `Move ${nameOf(id)}` }) }
  const nudge = (dx: number, dy: number) => {
    const q = piece && at(piece.id)
    if (!q) return
    const b = bounds(q.id), label = `Move ${q.name}`
    place(q.id, b.x(q.x + dx), b.y(q.y + dy), { commit: false })
    clearTimeout(run.current.timer)
    run.current.end = () => { clearTimeout(run.current.timer); run.current.end = () => {}; params.commit(label) }
    run.current.timer = window.setTimeout(endRun, NUDGE_RUN_MS)
  }
  /** put a piece at a place in the stack; 0 is the back */
  const stack = (id: string, to: number, how: { commit?: boolean; label?: string } = {}) => {
    endRun()
    const { edits: e, order } = now()
    write({ edits: { ...e, order: restack(order, id, to) } }, { label: `Restack ${nameOf(id)}`, ...how })
  }
  const step = (by: number) => { if (piece) stack(piece.id, now().order.indexOf(piece.id) + by) }

  const insert = (made: Omit<P, 'id'>, stem: string, to: number | null, label: string) => {
    endRun()
    const { edits: e, order } = now(), taken = [...o.declared.map((q) => q.id), ...Object.keys(e.added)]
    const id = nextId(stem, taken), name = nextName(made.name, order.map(nameOf))
    write({ edits: { ...e, added: { ...e.added, [id]: { ...made, name, id } }, order: restack([...order, id], id, to ?? order.length) } }, { label: `${label} ${name}` })
    o.onSelect(id)
    return id
  }
  /** make what a tool makes, in front of everything, and select it */
  const add = (kind: string, spot: { x: number; y: number }) => {
    const make = o.add?.[kind]
    if (!make) return null
    const id = insert(make({ x: Math.round(spot.x), y: Math.round(spot.y) }), kind, null, 'Add')
    o.onTool('select')
    // words first: when the piece opens on a text field, the next thing typed is what it says
    requestAnimationFrame(() => requestAnimationFrame(() => { const row = document.querySelector('.rk-panel .rk-row'); if (row?.matches('.rk-text')) row.querySelector('input')?.select() }))
    return id
  }
  const duplicate = (id: string) => {
    const q = at(id)
    if (!q) return null
    const { id: _id, ...rest } = q
    return insert({ ...rest, x: q.x + KEEP, y: q.y + KEEP } as unknown as Omit<P, 'id'>, id.replace(/-[a-z0-9]{4}$/, ''), now().order.indexOf(id) + 1, 'Duplicate as')
  }
  const remove = (id: string) => {
    endRun()
    const label = `Delete ${nameOf(id)}`, { over: { [id]: _changes, ...rest }, edits: e, order } = now(), { [id]: mine, ...added } = e.added
    write({ over: rest, edits: { order: order.filter((x) => x !== id), added, gone: mine ? e.gone : [...e.gone, id] } }, { label })
    o.onSelect(null)
  }

  /* dragging on the canvas */
  const drag = useRef<{ id: string; el: HTMLElement; px: number; py: number; x: number; y: number; scale: number; fit: ReturnType<typeof bounds>; before: PieceChanges; moving: boolean } | null>(null)
  const drop = (keep: boolean) => {
    const d = drag.current
    drag.current = null
    if (!d?.moving) return
    if (keep) params.commit(`Move ${nameOf(d.id)}`)
    else params.setValue(OVER, d.before, { commit: false })
  }
  const pieceAt = (t: EventTarget | null) => {
    let el = (t as HTMLElement | null)?.closest<HTMLElement>('[data-pieces] [data-layer]') ?? null
    while (el && !base(el.dataset.layer!)) el = el.parentElement?.closest<HTMLElement>('[data-pieces] [data-layer]') ?? null
    return el
  }
  const placing = !o.client && !!o.add && Object.hasOwn(o.add, o.tool)
  const hand: PieceHand | undefined = o.client ? undefined : {
    'data-placing': placing || undefined,
    onDragStart: (e) => { if (pieceAt(e.target)) e.preventDefault() }, // a picture would start the browser's own drag
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      if (o.tool !== 'select' || e.button !== 0) return
      const el = pieceAt(e.target), sheet = sheetOf(el), q = el && at(el.dataset.layer!)
      if (!el || !sheet || !q) return
      drag.current = { id: q.id, el, px: e.clientX, py: e.clientY, x: q.x, y: q.y, scale: sheet.getBoundingClientRect().width / sheet.offsetWidth || 1, fit: bounds(q.id, el), before: now().over, moving: false }
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      const d = drag.current
      if (!d) return
      let dx = e.clientX - d.px, dy = e.clientY - d.py
      if (!d.moving) {
        if (Math.hypot(dx, dy) < SLOP) return
        endRun()
        d.moving = true
        d.before = now().over
        d.el.setPointerCapture(e.pointerId)
        if (o.selected !== d.id) o.onSelect(d.id)
      }
      if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0 }
      place(d.id, d.fit.x(d.x + dx / d.scale), d.fit.y(d.y + dy / d.scale), { commit: false })
    },
    onPointerUp: () => drop(true),
    onPointerCancel: () => drop(false),
  }

  /** a click on the canvas while an adding tool is on. True when it was this hook's to handle */
  const click = (e: MouseEvent<HTMLElement>) => {
    if (!placing) return false
    const sheet = e.currentTarget.querySelector<HTMLElement>('.rk-scr[data-current] [data-pieces]'), r = sheet?.getBoundingClientRect()
    if (!sheet || !r || e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) { shellToast('Click on the artwork to add it there'); return true }
    const scale = r.width / sheet.offsetWidth || 1
    add(o.tool, { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale })
    return true
  }

  useHotkeys({ esc: { run: () => drop(false), when: () => !!drag.current?.moving } }, [], { priority: 20 })
  const live = !!piece && !o.client
  const key = (dx: number, dy: number) => ({ run: () => nudge(dx, dy) })
  useHotkeys(live ? {
    arrowleft: key(-1, 0), arrowright: key(1, 0), arrowup: key(0, -1), arrowdown: key(0, 1),
    'shift+arrowleft': key(-10, 0), 'shift+arrowright': key(10, 0), 'shift+arrowup': key(0, -10), 'shift+arrowdown': key(0, 10),
    ']': { run: () => step(1), label: 'Bring forward', group: 'Pieces' }, '[': { run: () => step(-1), label: 'Send back', group: 'Pieces' },
    'shift+]': { run: () => stack(piece.id, Infinity), label: 'Bring to the front', group: 'Pieces' }, 'shift+[': { run: () => stack(piece.id, 0), label: 'Send to the back', group: 'Pieces' },
    'mod+d': { run: () => { duplicate(piece.id) }, label: 'Duplicate', group: 'Pieces' },
    'backspace,delete': { run: () => remove(piece.id), label: 'Delete', group: 'Pieces' },
  } : {}, [live])

  const commands: ShellCommand[] = live ? [
    { label: `Bring ${piece.name} to the front`, run: () => stack(piece.id, Infinity) }, { label: `Send ${piece.name} to the back`, run: () => stack(piece.id, 0) },
    { label: `Duplicate ${piece.name}`, run: () => { duplicate(piece.id) } }, { label: `Delete ${piece.name}`, run: () => remove(piece.id) },
  ] : []

  return {
    /** the pieces as they stand, back to front: draw the artwork from this */
    list,
    /** the selected piece, or null when nothing is selected or it is gone */
    piece,
    /** the same list for another set of values: a version on the board */
    from: (values: Record<string, unknown>) => listPieces(o.declared, values[OVER], values[EDITS] as PieceEdits),
    /** a piece as it was declared or added, before any change: the defaults of its rows */
    base, nameOf,
    select: o.onSelect, move, stack, add, duplicate, remove,
    /** for <FlowStage hand>, and the first thing to ask in onCanvasClick after notes */
    hand, click,
    /** what can be done to the selected piece, for the palette */
    commands,
  }
}
export type Pieces<P extends PieceBase = PieceBase> = ReturnType<typeof usePieces<P>>

/** The pieces as rows, the front one first. Click a row to select it, drag it to change what sits in front. */
export function PieceList<P extends PieceBase>({ pieces, icon, label }: { pieces: Pieces<P>; icon?: (piece: P) => ReactNode; label?: (piece: P) => string }) {
  const box = useRef<HTMLDivElement>(null)
  const drag = useRef<{ id: string; y: number; from: number; moving: boolean } | null>(null)
  const n = pieces.list.length
  const down = (e: PointerEvent<HTMLDivElement>) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>('[data-piece]')?.dataset.piece
    if (id && e.button === 0 && e.pointerType !== 'touch') drag.current = { id, y: e.clientY, from: pieces.list.findIndex((q) => q.id === id), moving: false }
  }
  const over = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d) return
    const rows = [...box.current!.querySelectorAll<HTMLElement>('[data-piece]')]
    if (!d.moving) {
      if (Math.abs(e.clientY - d.y) < SLOP) return
      d.moving = true
      rows.find((r) => r.dataset.piece === d.id)?.setPointerCapture(e.pointerId)
      pieces.select(d.id)
    }
    // its place is how many of the other rows' middles are above the pointer
    const above = rows.filter((r) => r.dataset.piece !== d.id).filter((r) => { const b = r.getBoundingClientRect(); return b.top + b.height / 2 < e.clientY }).length
    const to = n - 1 - above
    if (to !== pieces.list.findIndex((q) => q.id === d.id)) pieces.stack(d.id, to, { commit: false })
  }
  const up = (keep: boolean) => {
    const d = drag.current
    drag.current = null
    if (!d?.moving) return
    pieces.stack(d.id, keep ? pieces.list.findIndex((q) => q.id === d.id) : d.from, { commit: keep })
  }
  if (!n) return <div className="rk-empty">Nothing left here. Pick a tool below, then click the artwork.</div>
  return (
    <div ref={box} className="rk-pieces" onPointerDown={down} onPointerMove={over} onPointerUp={() => up(true)} onPointerCancel={() => up(false)}>
      {[...pieces.list].reverse().map((q) => (
        <button key={q.id} type="button" data-piece={q.id} className={q.id === pieces.piece?.id ? 'rk-li rk-sel' : 'rk-li'} aria-pressed={q.id === pieces.piece?.id}
          title="Drag to change what sits in front, or press [ and ]" onClick={() => pieces.select(q.id)}>{icon?.(q)}<span className="rk-li-t">{label?.(q) || q.name}</span></button>
      ))}
    </div>
  )
}
