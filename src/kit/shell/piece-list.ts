/* Pieces, the part with no React: which pieces an artwork has, in what order, and what a person changed about them.

   The tool declares the pieces it starts with, back to front. What a person does to them is kept beside that list,
   never in a copy of it, so a piece added to the code later still shows up in a document someone already edited:
     over     what differs on each piece, by id (the same map useItemParams reads and writes)
     edits    the order, once it isn't the declared one; the declared pieces they deleted; the pieces they added
   Both are pruned back to nothing when everything is as declared, so "unchanged" compares as unchanged. */
import { equal } from '../core/schema'

export interface PieceBase { id: string; name: string; x: number; y: number }
export type PieceChanges = Record<string, Record<string, unknown>>
export interface PieceEdits { order?: string[]; gone?: string[]; added?: Record<string, PieceBase> }

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const strings = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string'))] : [])

/** Edits can arrive in a link, so nothing about their shape is taken on trust. */
export function readEdits(raw: unknown): Required<PieceEdits> {
  const v = isObj(raw) ? raw : {}
  const added = Object.entries(isObj(v.added) ? v.added : {}).filter(([, q]) => isObj(q) && typeof q.name === 'string' && Number.isFinite(q.x) && Number.isFinite(q.y))
  return { order: strings(v.order), gone: strings(v.gone), added: Object.fromEntries(added.map(([id, q]) => [id, { ...(q as object), id } as PieceBase])) }
}

/** Every piece's id, back to front. A declared piece the stored order has never heard of takes its declared place:
    right in front of the piece declared before it. */
export function orderOf(declared: PieceBase[], edits: PieceEdits): string[] {
  const { order, gone, added } = readEdits(edits)
  const mine = declared.map((q) => q.id).filter((id) => !gone.includes(id))
  const extra = Object.keys(added).filter((id) => !mine.includes(id))
  const out = order.filter((id) => mine.includes(id) || extra.includes(id))
  mine.forEach((id, i) => {
    if (out.includes(id)) return
    const before = mine.slice(0, i).filter((x) => out.includes(x)).at(-1)
    out.splice(before ? out.indexOf(before) + 1 : 0, 0, id)
  })
  return [...out, ...extra.filter((id) => !out.includes(id))]
}

/** The pieces as they stand, back to front: declared or added, with the person's changes over them. */
export function listPieces<P extends PieceBase>(declared: P[], changes: unknown, edits: PieceEdits): P[] {
  const over = isObj(changes) ? changes : {}, { added } = readEdits(edits)
  return orderOf(declared, edits).map((id) => ({ ...(declared.find((q) => q.id === id) ?? added[id]), ...(isObj(over[id]) ? over[id] : {}), id }) as P)
}

/** Edits with everything that matches the declaration left out. */
export function pruneEdits(declared: PieceBase[], edits: PieceEdits): PieceEdits {
  const { gone, added } = readEdits(edits), order = orderOf(declared, edits)
  return {
    ...(equal(order, orderOf(declared, { gone, added })) ? {} : { order }),
    ...(gone.length ? { gone } : {}),
    ...(Object.keys(added).length ? { added } : {}),
  }
}

/** Set values on one piece, keeping only what differs from how it was declared or added. */
export function changePiece(changes: PieceChanges, base: PieceBase, patch: Record<string, unknown>): PieceChanges {
  const { [base.id]: old, ...rest } = changes
  const mine = Object.entries({ ...old, ...patch }).filter(([k, v]) => !equal(v, (base as unknown as Record<string, unknown>)[k]))
  return mine.length ? { ...rest, [base.id]: Object.fromEntries(mine) } : rest
}

/** Move one id to a place in the order (0 is the back). */
export function restack(order: string[], id: string, to: number): string[] {
  if (!order.includes(id)) return order
  const rest = order.filter((x) => x !== id)
  rest.splice(Math.min(rest.length, Math.max(0, to)), 0, id)
  return rest
}

/** "Text", then "Text 2", "Text 3". */
export function nextName(name: string, taken: string[]): string {
  const stem = name.replace(/ \d+$/, '')
  let n = 1, out = stem
  while (taken.includes(out)) out = `${stem} ${++n}`
  return out
}

/** An id no piece has. Not a running number: one freed by a deletion would hand its notes to the next piece added. */
export function nextId(stem: string, taken: string[], seed = Date.now()): string {
  for (let n = seed; ; n++) {
    const id = `${stem}-${n.toString(36).slice(-4)}`
    if (!taken.includes(id)) return id
  }
}
