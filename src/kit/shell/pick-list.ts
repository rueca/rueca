/* Picks, the part with no React: what a kept version is, which one you are looking at, and how the starred ones
   read to an agent.

   A version is a complete set of the values a pick covers (every shareable value, minus the ones the tool says are
   about viewing: the current screen, the device frame). Two kinds share one list:
     an option   declared by whoever built the tool ("three directions"). It stays in the list, starred or not.
     a pick      a state the person starred. It exists only while it is starred.
   A pick also keeps where the person was when they starred it (the screen, and the playhead when they were in
   Motion), so going back to it from the list lands there too. That part is never compared: the board shows every
   version on the screen you are on. */
import type { AnyParams } from '../core/params'
import { coerce, equal, isValueDef } from '../core/schema'
import { captureSnapshot, type StudioSnapshot } from '../core/notes'

export interface PickOption { name: string; values: Record<string, unknown> }
export interface Kept {
  name: string; values: Record<string, unknown>; at: string
  /** where they were: the `where` keys (the current screen) as they stood when it was starred */
  where?: Record<string, unknown>
  /** the playhead in ms, when they starred it in Motion */
  t?: number
}
/** What the browser keeps, per tool. `sent` maps a starred name to the note that carried it ('copied': it left as a prompt). */
export interface PickStore { own: Kept[]; stars: string[]; sent: Record<string, string> }
export interface Version {
  name: string
  /** the complete version: every key a pick covers */
  values: Record<string, unknown>
  star: boolean
  /** starred by the person from a state of their own, not one of the tool's options */
  own: boolean
  /** what the canvas shows right now */
  current: boolean
  sent: boolean
  /** the state on the canvas when it matches no version: offered on the board so it can be starred there */
  now?: boolean
  /** a pick's place and playhead (see Kept) */
  where?: Record<string, unknown>
  t?: number
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** The keys a version holds: the ones named in `keys` (default: every shareable value), minus `except`. */
export function pickKeys(params: AnyParams, o: { keys?: string[]; except?: string[] } = {}): string[] {
  return Object.keys(params.getState().defaults).filter((k) => {
    const d = params.defs[k] as { share?: boolean } | undefined
    return !!d && isValueDef(params.defs[k]) && d.share !== false && (!o.keys || o.keys.includes(k)) && !o.except?.includes(k)
  })
}

/** The keys that say where someone is (named in `where`), minus any a version holds: a pick keeps them, never compares them. */
export function placeKeys(params: AnyParams, where: string[] | undefined, keys: string[]): string[] {
  return (where ?? []).filter((k, i, all) => all.indexOf(k) === i && !!params.defs[k] && isValueDef(params.defs[k]) && !keys.includes(k))
}

/** A complete version from a partial one: the given values where they fit their control, the defaults elsewhere. */
export function fullVersion(params: AnyParams, keys: string[], values: Record<string, unknown>): Record<string, unknown> {
  const defaults = params.getState().defaults as Record<string, unknown>
  const out: Record<string, unknown> = {}
  for (const k of keys) {
    const r = Object.prototype.hasOwnProperty.call(values, k) ? coerce(params.defs[k], values[k]) : null
    out[k] = structuredClone(r?.ok ? r.value : defaults[k])
  }
  return out
}

/** The same keys read off the values on the canvas. */
export const versionOf = (keys: string[], values: Record<string, unknown>) => Object.fromEntries(keys.map((k) => [k, values[k]]))
const same = (keys: string[], a: Record<string, unknown>, b: Record<string, unknown>) => keys.every((k) => equal(a[k], b[k]))

/** A, B … Z, AA, AB: short enough to say out loud ("go with B"). */
export function pickLetter(n: number): string {
  let s = ''
  for (let i = n; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s
  return s
}

export const EMPTY_PICKS: PickStore = { own: [], stars: [], sent: {} }

/** What was saved, made safe: only shapes we wrote, values that still fit the schema, no two picks with one name. */
export function readPickStore(raw: unknown, params: AnyParams, keys: string[], place: string[] = []): PickStore {
  if (!isObj(raw)) return { ...EMPTY_PICKS }
  const seen = new Set<string>()
  const own = (Array.isArray(raw.own) ? raw.own : []).flatMap((p): Kept[] => {
    if (!isObj(p) || typeof p.name !== 'string' || !p.name.trim() || p.name.length > 80 || !isObj(p.values) || seen.has(p.name)) return []
    seen.add(p.name)
    const where = isObj(p.where) && place.length ? fullVersion(params, place, p.where) : undefined
    const t = typeof p.t === 'number' && Number.isFinite(p.t) && p.t >= 0 ? Math.round(p.t) : undefined
    return [{ name: p.name, values: fullVersion(params, keys, p.values), at: typeof p.at === 'string' ? p.at : '', ...(where ? { where } : {}), ...(t !== undefined ? { t } : {}) }]
  })
  const stars = [...new Set((Array.isArray(raw.stars) ? raw.stars : []).filter((s): s is string => typeof s === 'string' && s.length <= 80))]
  const sent = Object.fromEntries(Object.entries(isObj(raw.sent) ? raw.sent : {}).filter((e): e is [string, string] => typeof e[1] === 'string' && e[1].length <= 80))
  return { own, stars, sent }
}

/** The list as drawn: the tool's options first, then the person's picks in the order they were starred. */
export function listPicks(store: PickStore, options: PickOption[], params: AnyParams, keys: string[], values: Record<string, unknown>): Version[] {
  const names = new Set<string>()
  const all: Omit<Version, 'current'>[] = []
  for (const o of options) {
    if (names.has(o.name)) continue
    names.add(o.name)
    all.push({ name: o.name, values: fullVersion(params, keys, o.values), star: store.stars.includes(o.name), own: false, sent: o.name in store.sent })
  }
  for (const p of store.own) {
    if (names.has(p.name)) continue
    names.add(p.name)
    all.push({ name: p.name, values: p.values, star: true, own: true, sent: p.name in store.sent, ...(p.where ? { where: p.where } : {}), ...(p.t !== undefined ? { t: p.t } : {}) })
  }
  // two versions can hold the same values (a pick starred from an option): the person's own is the one they mean
  const at = [...all].reverse().find((p) => same(keys, p.values, values))
  return all.map((p) => ({ ...p, current: p === at }))
}

/** The board's tiles: every version, with the state on the canvas first when it is none of them. */
export function boardTiles(list: Version[], keys: string[], values: Record<string, unknown>): Version[] {
  if (list.some((p) => p.current)) return list
  return [{ name: 'Now', values: versionOf(keys, values), star: false, own: true, current: true, sent: false, now: true }, ...list]
}

/** The next free name for a pick: the first letter not in use. */
export function nextPickName(taken: string[]): string {
  for (let n = 1; ; n++) {
    const name = `Pick ${pickLetter(n)}`
    if (!taken.includes(name)) return name
  }
}

/** A version as the agent gets it: the link that opens it, and `changed` cut down to the keys a version holds
    (the screen is not part of what they picked). A pick's link opens where they starred it, at its playhead. */
export function pickSnapshot(params: AnyParams, keys: string[], pick: Pick<Version, 'name' | 'values' | 'where' | 't'>): StudioSnapshot {
  const snap = captureSnapshot({ params, values: { ...pick.where, ...pick.values } })
  return { ...snap, changed: Object.fromEntries(Object.entries(snap.changed).filter(([k]) => keys.includes(k))), pick: { name: pick.name, keys }, ...(pick.t !== undefined ? { t: pick.t } : {}) }
}

/** The starred versions as a prompt, for the clipboard when no dev server is listening. */
export function formatPicksPrompt(tool: string, picks: { name: string; snapshot: StudioSnapshot }[]): string {
  const one = picks.length === 1
  const body = picks.map((p, i) => {
    const lines = Object.entries(p.snapshot.changed).map(([k, c]) => `- ${c.label} (\`${k}\`): ${JSON.stringify(c.value)} (default ${JSON.stringify(c.default)})`)
    return `${i + 1}. ${p.name}\n${lines.join('\n') || '- (the defaults)'}\nOpen it: ${p.snapshot.url}`
  }).join('\n\n')
  return `${one ? 'The version' : `The ${picks.length} versions`} I starred in ${tool}. Each key is a param in the schema.\n\n${body}\n\n` +
    (one ? 'This is the one: make these values the defaults.\n' : 'These are my shortlist. Tell me what they share and where they differ before changing any defaults.\n')
}
