/* Picks: star what you see, keep it, compare the kept versions side by side, and hand the starred ones to the agent.

     const picks = usePicks(params, { except: ['screen'], where: ['screen'], options: [{ name: 'Soft', values: { radius: 22 } }] })
     nav:      <NavSection title="Versions" actions={<PickActions picks={picks} />}><PickList picks={picks} /></NavSection>
     canvas:   {picks.board ? <PickBoard picks={picks} render={(values) => <Artifact values={values} />} /> : …}

   S stars the state on the canvas, B opens the board. A pick remembers the screen (`where`) and, starred in Motion,
   the playhead (`playhead`): a click on it in the list goes back there; the board keeps you on your screen. A starred version goes to the agent as a `values` note
   (.rueca/notes, the same files as comments) marked `snapshot.pick`; with no dev server it leaves as a prompt.

   With `tuned: p.data<Tunings>({})` in the schema, an option keeps what is changed on it when another is opened, in
   the client's link too, and a change to that option in the code still comes through. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useStore } from 'zustand'
import { equal } from '../core/schema'
import { LayoutGrid, RotateCcw, Send, Star } from 'lucide-react'
import type { AnyParams } from '../core/params'
import { copyText } from '../core/io'
import { useHotkeys } from '../core/hotkeys'
import { deleteNote, findNotesEndpoint, sendNote } from '../core/notes'
import { asBuilt, boardTiles, catchUp, differing, formatPicksPrompt, fullVersion, leaveFor, listPicks, nextPickName, openVersion, pickKeys, pickSnapshot, placeKeys, readPickStore, readTunings, same, versionOf, type Kept, type PickOption, type PickStore, type Version } from './pick-list'
import { IconButton, shellToast } from './Shell'
import { isClientLink } from './tool'

export function usePicks(params: AnyParams, o: {
  /** versions the tool offers ("three directions"): each is the defaults with these values over them */
  options?: PickOption[]
  /** what a version holds, as schema keys (default: every value that travels in a share link). Name the values
      that make up the design someone would choose between… */
  keys?: string[]
  /** …or name the ones that are about viewing, not the design, and are left as they are: the current screen, the device frame */
  except?: string[]
  /** the schema key that keeps each option's own changes, a `p.data<Tunings>({})` (default 'tuned'). Without it an
      option always opens as it was built */
  tuned?: string
  /** false when the tool draws no <PickBoard>: B is left alone */
  board?: boolean
  /** where the person is, as schema keys (the current screen): a pick keeps them, and going back to it from the
      list returns there. Never part of what is compared */
  where?: string[]
  /** the clock while its playhead is on screen (the Motion tab), otherwise null: a pick starred then keeps the
      time, and going back to it puts the playhead there once the clock is given again */
  playhead?: { time(): number; seek(t: number): void; pause(): void } | null | false
  /** after going back to a pick from the list: clear a selection, and open Motion when it has a playhead (`t`) */
  onOpen?: (pick: Version) => void
} = {}) {
  const only = o.keys?.join('|'), except = o.except?.join('|'), wh = o.where?.join('|')
  const kept = o.tuned ?? 'tuned', tunedKey = params.defs[kept]?.type === 'data' ? kept : null
  const keys = useMemo(() => pickKeys(params, { keys: only?.split('|'), except: [...(except?.split('|') ?? []), ...(tunedKey ? [tunedKey] : [])] }), [params, only, except, tunedKey])
  const place = useMemo(() => placeKeys(params, wh?.split('|'), keys), [params, wh, keys])
  const storage = `studio:${params.id}:picks`
  const [store, setStore] = useState<PickStore>(() => { try { return readPickStore(JSON.parse(localStorage.getItem(storage) ?? 'null'), params, keys, place) } catch { return readPickStore(null, params, keys, place) } })
  useEffect(() => { try { store.own.length || store.stars.length ? localStorage.setItem(storage, JSON.stringify(store)) : localStorage.removeItem(storage) } catch { /* private mode: picks last for the visit */ } }, [store, storage])
  const values = useStore(params, (s) => s.values) as Record<string, unknown>
  const [board, setBoard] = useState(false)
  const [online, setOnline] = useState(false)
  useEffect(() => { let live = true; findNotesEndpoint().then((u) => { if (live) setOnline(!!u) }); return () => { live = false } }, [])

  const options = o.options ?? []
  /** the versions for a state of the store: the one being drawn, or (in a handler) the one it holds by now */
  const read = (v: Record<string, unknown>) => {
    const tuned = tunedKey ? readTunings(v[tunedKey], options, params, keys) : null
    return { values: v, tuned, open: tuned ? openVersion(tuned, options, params, keys, v) : {}, list: listPicks(store, options, params, keys, v, tuned) }
  }
  const live = () => read(params.values() as Record<string, unknown>)
  const list = read(values).list
  const current = list.find((p) => p.current)
  const starred = list.filter((p) => p.star)
  const unsent = starred.filter((p) => !p.sent)

  /* An option changed in the code since this browser last saw it (the agent answered a note) reaches the canvas, and
     the changes kept for it, under the person's own. A client's link shows what was sent, so it is left alone. */
  const built = JSON.stringify(asBuilt(options, params, keys))
  useLayoutEffect(() => {
    if (!tunedKey || !options.length || isClientLink()) return
    const at = `studio:${params.id}:built`
    try {
      const was = localStorage.getItem(at)
      if (was === built) return
      const now = live(), next = was ? catchUp(JSON.parse(was), now.tuned ?? {}, options, params, keys, now.values) : null
      if (next) params.replace({ ...next.values, [tunedKey]: next.tuned }, { history: false })
      localStorage.setItem(at, built)
    } catch { /* private mode: nothing is remembered between visits, so nothing can be behind */ }
  }, [params, built, tunedKey]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (import.meta.env?.DEV && options.length > 1 && !tunedKey) console.warn('[rueca] options lose what is changed on them when another is opened. Add `tuned: p.data<Tunings>({})` to the schema to keep it.')
  }, [options.length, tunedKey])

  /** a version left the starred set: forget that it was sent, and take its note back out of the agent's folder */
  const unsend = (s: PickStore, name: string) => {
    const { [name]: id, ...sent } = s.sent, { [name]: _as, ...as } = s.as ?? {}
    if (id && id !== 'copied') deleteNote(id).catch(() => { /* the folder is the agent's to tidy if the server is gone */ })
    return { sent, as }
  }
  const toggle = (name: string) => {
    const p = list.find((x) => x.name === name)
    if (!p) return
    if (p.own) {
      const { tuned } = live()
      if (tunedKey && tuned?.pick && tuned.at === name) params.replace({ [tunedKey]: { ...tuned, at: '', pick: undefined } }, { history: false })
      setStore((s) => ({ ...s, own: s.own.filter((x) => x.name !== name), ...unsend(s, name) })); shellToast(`${name} removed`)
    }
    else if (p.star) setStore((s) => ({ ...s, stars: s.stars.filter((x) => x !== name), ...unsend(s, name) }))
    else setStore((s) => ({ ...s, stars: [...s.stars, name] }))
  }
  /** star the state on the canvas: a new pick, or the star of the version it already is. An option changed by hand is
      a state of its own: it becomes a pick, and the option goes on from there */
  const star = () => {
    if (current && !current.tuned) return toggle(current.name)
    const name = nextPickName(list.map((p) => p.name))
    const t = o.playhead ? o.playhead.time() : NaN
    const kept: Kept = { name, values: structuredClone(versionOf(keys, values)), at: new Date().toISOString(), ...(place.length ? { where: structuredClone(versionOf(place, values)) } : {}), ...(Number.isFinite(t) ? { t: Math.max(0, Math.round(t)) } : {}) }
    setStore((s) => ({ ...s, own: [...s.own, kept] }))
    shellToast(`Starred as ${name}`)
  }
  /** what else changes when a version is opened: which one that is, and what the one being left keeps */
  const opening = (p: Pick<Version, 'name' | 'own'>, now: ReturnType<typeof read>) => (tunedKey && now.tuned ? { [tunedKey]: leaveFor(p, now.tuned, options, params, keys, now.values) } : {})
  /** put an option back as it was built, open or not, as one undo step */
  const reset = (name: string) => {
    const { tuned, open: at } = live(), option = options.find((x) => x.name === name)
    if (!tunedKey || !tuned || !option) return
    const { [name]: _mine, ...of } = tuned.of ?? {}
    params.patch(structuredClone(at.option === option ? { ...fullVersion(params, keys, option.values), [tunedKey]: { ...tuned, at: name } } : { [tunedKey]: { ...tuned, of } }), { label: `Reset ${name}` })
  }

  /** the version the canvas is on, by name, and which of its values were changed by hand since: what a note says
      it was written on. Undefined when it is none */
  const version = (): { name: string; tuned?: string[] } | undefined => {
    const now = live(), name = now.open.name ?? now.list.find((p) => p.current)?.name
    if (!name) return undefined
    const p = now.list.find((x) => x.name === name), changed = p?.own ? differing(keys, now.values, p.values) : p?.tuned
    return { name, ...(changed?.length ? { tuned: changed } : {}) }
  }
  /** every value as it would be with that version open (for a note about a version that isn't), or null if it is gone */
  const stateOf = (name: string): { values: Record<string, unknown>; tuned?: string[] } | null => {
    const now = live(), p = now.list.find((x) => x.name === name)
    if (name === now.open.name) return { values: now.values, tuned: version()?.tuned }
    return p ? { values: { ...now.values, ...p.values, ...opening(p, now) }, tuned: p.tuned } : null
  }
  /** is this an option other than the open one? What is said about it doesn't belong on the canvas right now */
  const elsewhere = (name: string | undefined) => { const at = live().open; return !!tunedKey && !!name && at.name !== name && options.some((x) => x.name === name) }

  /** put a version on the canvas, as one undo step. From the list a pick also takes you back to where it was
      starred (its screen, its playhead); `here` (the board) leaves you where you are */
  const seek = useRef<number | null>(null)
  const [, bump] = useState(0)
  const open = (name: string, how: { here?: boolean } = {}) => {
    const now = live(), p = now.list.find((x) => x.name === name)
    if (!p) return
    const there = !how.here && p.where && !place.every((k) => equal(p.where![k], now.values[k])) ? p.where : null
    const to = opening(p, now)
    if (there || !same(keys, p.values, now.values)) params.patch(structuredClone({ ...there, ...p.values, ...to }), { label: name })
    else if (Object.keys(to).length) params.replace(structuredClone(to), { history: false })   // it looks the same: not an undo step
    if (how.here) return
    seek.current = p.t ?? null
    if (p.t !== undefined) bump((n) => n + 1)   // a render to land the playhead in, even when nothing else changed
    o.onOpen?.(p)
  }
  // the playhead goes back once the clock is given (the tool opened Motion in onOpen), after the stage has set it up
  const clock = o.playhead || null
  useEffect(() => {
    const t = seek.current
    if (t === null) return
    seek.current = null
    if (clock) requestAnimationFrame(() => { clock.pause(); clock.seek(t) })
  })

  const describe = (ps: Version[]) => { const now = live(); return ps.map((p) => ({ name: p.name, snapshot: pickSnapshot(params, keys, p, opening(p, now)) })) }
  const count = (n: number) => `${n} ${n === 1 ? 'pick' : 'picks'}`
  /** the starred versions the agent hasn't had yet: to its folder, or to the clipboard as a prompt */
  const send = async () => {
    if (!unsent.length) return
    const items = describe(unsent)
    const ids: Record<string, string> = {}, as = Object.fromEntries(unsent.filter((p) => !p.own).map((p) => [p.name, structuredClone(p.values)]))
    if (online) {
      try { for (const i of items) ids[i.name] = (await sendNote({ kind: 'values', text: `Starred: ${i.name}`, snapshot: i.snapshot })).id } catch { /* what did go is recorded below */ }
      const went = Object.keys(ids).length
      shellToast(went === items.length ? `${count(went)} sent to the agent` : 'Couldn’t reach the notes server. Nothing was lost.')
    } else {
      if (!(await copyText(formatPicksPrompt(params.id, items)))) return shellToast('Couldn’t copy. Is the page focused?')
      for (const i of items) ids[i.name] = 'copied'
      shellToast('Copied as a prompt: paste it to your agent')
    }
    // an option sent again after more changes replaces its earlier note
    for (const name of Object.keys(ids)) if (store.sent[name] && store.sent[name] !== 'copied') deleteNote(store.sent[name]).catch(() => { /* as in unsend */ })
    setStore((s) => ({ ...s, sent: { ...s.sent, ...ids }, as: { ...s.as, ...Object.fromEntries(Object.entries(as).filter(([k]) => k in ids)) } }))
  }
  /** every starred version as a prompt, sent before or not (for the palette) */
  const copy = async () => {
    if (!starred.length) return shellToast('Nothing is starred yet. Press S on a version you like.')
    shellToast((await copyText(formatPicksPrompt(params.id, describe(starred)))) ? `${count(starred.length)} copied as a prompt` : 'Couldn’t copy. Is the page focused?')
  }

  const act = useRef({ star })
  act.current = { star }
  const withBoard = o.board !== false
  useHotkeys({
    s: { run: () => act.current.star(), label: 'Star what you see', group: 'Picks' },
    ...(withBoard ? { b: { run: () => setBoard((b) => !b), label: 'Compare versions', group: 'Picks' } } : {}),
  }, [withBoard])

  return {
    list, current, star, toggle, open, reset, send, copy, online,
    version, stateOf, elsewhere, tunedKey,
    /** every value on the canvas right now, the ones no version holds included */
    values,
    /** the board's tiles: every version, and the canvas's own state first when it is none of them */
    tiles: boardTiles(list, keys, values),
    /** how many are starred, and how many of those the agent hasn't had */
    count: starred.length, unsent: unsent.length,
    /** is the canvas showing the versions side by side */
    board: withBoard && board, setBoard,
  }
}
export type Picks = ReturnType<typeof usePicks>

function StarButton({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return <button type="button" className="rk-star" aria-pressed={on} title={label} aria-label={label} onClick={(e) => { e.stopPropagation(); onClick() }}><Star className="rk-i" /></button>
}

/** The two actions on the Versions header: star what you see, and the board. */
export function PickActions({ picks }: { picks: Picks }) {
  const starred = !!picks.current?.star && !picks.current.tuned
  return (
    <>
      <IconButton small label={starred ? 'Starred  S' : 'Star what you see  S'} pressed={starred} onClick={picks.star}><Star className="rk-i" /></IconButton>
      <IconButton small label="Compare side by side  B" pressed={picks.board} onClick={() => picks.setBoard(!picks.board)}><LayoutGrid className="rk-i" /></IconButton>
    </>
  )
}

/** The versions as rows in the left column: click one to see it, star or unstar it at the row's end. One changed by
    hand can be put back as it was built. */
export function PickList({ picks }: { picks: Picks }) {
  return (
    <>
      {picks.list.length === 0 && <div className="rk-empty rk-pk-empty">Press S to star what you see. It is kept here, and it can go to the agent.</div>}
      {picks.list.map((p) => (
        <div key={p.name} className="rk-pk" data-current={p.current || undefined}>
          <button type="button" aria-current={p.current || undefined} onClick={() => picks.open(p.name)}>{p.name}{p.sent && <small>Sent</small>}</button>
          {p.tuned && <button type="button" className="rk-star" title={`Reset ${p.name}`} aria-label={`Reset ${p.name}`} onClick={() => picks.reset(p.name)}><RotateCcw className="rk-i" /></button>}
          <StarButton on={p.star} label={p.star ? (p.own ? `Remove ${p.name}` : `Unstar ${p.name}`) : `Star ${p.name}`} onClick={() => picks.toggle(p.name)} />
        </div>
      ))}
      {picks.unsent > 0 && <button type="button" className="rk-btn rk-pk-send" onClick={picks.send}><Send className="rk-i" />{picks.online ? `Send ${picks.unsent} to agent` : `Copy ${picks.unsent} for agent`}</button>}
    </>
  )
}

/**
 * The versions side by side on the canvas, a star in each tile's corner. `render` draws the artifact for one
 * version: it gets the canvas's own values with that version's over them, so the screen and frame stay as they are.
 * A click puts a version on the canvas; a second click (or Enter) leaves the board on it.
 */
export function PickBoard({ picks, render }: { picks: Picks; render: (values: Record<string, unknown>, pick: Version) => ReactNode }) {
  const tiles = picks.tiles
  return (
    <div className="rk-board" style={{ gridTemplateColumns: `repeat(${Math.min(tiles.length, 4)}, max-content)` }}>
      {tiles.map((p) => (
        <div key={p.now ? ' now' : p.name} className="rk-tile" data-version={p.now ? undefined : p.name} data-current={p.current || undefined}>
          <div className="rk-tile-h"><span>{p.name}</span>
            <StarButton on={p.star} label={p.now ? 'Star this  S' : p.star ? (p.own ? `Remove ${p.name}` : `Unstar ${p.name}`) : `Star ${p.name}`} onClick={() => (p.now ? picks.star() : picks.toggle(p.name))} />
          </div>
          <div className="rk-tile-b" role="button" tabIndex={0} aria-label={`Open ${p.name}`} aria-current={p.current || undefined}
            onClick={(e) => { e.stopPropagation(); if (p.current || e.detail > 1) picks.setBoard(false); else picks.open(p.name, { here: true }) }}
            onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) { picks.open(p.name, { here: true }); picks.setBoard(false) } }}>
            {render({ ...picks.values, ...p.values }, p)}
          </div>
        </div>
      ))}
    </div>
  )
}
