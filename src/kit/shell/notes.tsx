/* Notes: point, note, batch, send. A note is pinned to a thing on the canvas (anything with data-layer) and records
   the state it was written on (values, screen, time) and, in a React dev build, where that thing lives in the code.
   Notes queue up as drafts and go to the agent as one batch, through the same notes server and files as before
   (.rueca/notes). With no server they leave as a prompt.

   A client has no server and no account. Their comments ride back to the designer inside a link (`&notes=`), and
   land as drafts: the designer reads them, edits or removes them, and decides what the agent gets. */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Send } from 'lucide-react'
import type { AnyParams } from '../core/params'
import { copyText } from '../core/io'
import { captureSnapshot, findNotesEndpoint, formatNotePrompt, noteTurn, refreshNotes, sendNote, setNoteStatus, watchNotes, type NoteMessage, type NoteSource, type StudioNote, type StudioSnapshot } from '../core/notes'
import { locateElement, sourceLabel } from './locate'
import { packComments, unpackComments } from './link-notes'
import { LAYOUT_EVENT, shellToast, useShellRoot } from './Shell'
import { PanelHead, Crumb } from './rows'
import type { Picks } from './picks'
import type { PageView } from './page'
import { PAGE_SIZES, pageName, revealPiece } from './page-size'

export interface Draft { id: string; text: string; target: string; x: number; y: number; snapshot: StudioSnapshot; from?: 'client'; source?: NoteSource }
export interface NoteView {
  key: string
  n: number
  text: string
  target?: string
  /** draft: not sent yet · sent: the agent's move · answered: yours · done: closed */
  status: 'draft' | 'sent' | 'answered' | 'done'
  from?: 'client'
  replies: NoteMessage[]
  snapshot: StudioSnapshot
  source?: NoteSource
  sentId?: string
}

export function useNoteQueue(params: AnyParams, clock?: { time(): number }, picks?: Picks, page?: PageView) {
  const versions = useRef(picks), looking = useRef(page)
  versions.current = picks
  looking.current = page
  /** the state a note is written on, the version that is and the size the page is seen at; or, for a comment that
      came by link, that version's state and that size */
  const snap = useCallback((name?: string, at?: { width: number; height: number }): StudioSnapshot => {
    const v = versions.current, pg = looking.current, there = name ? v?.stateOf(name) : null
    const s = captureSnapshot(there ? { params, values: there.values } : { params, clock })
    const on = name ? { name, ...(there?.tuned?.length ? { tuned: there.tuned } : {}) } : v?.version()
    if (v?.tunedKey) delete s.changed[v.tunedKey]   // the other versions' changes: not what this note is about
    if (pg?.key) {
      const seen = at ?? pg.seen()
      s.view = { ...s.view, ...seen, page: pageName(seen.width, 48) }
      delete s.changed[pg.key]   // `view` says it
      s.values = { ...s.values, [pg.key]: seen.width }
      s.url = params.shareURL({ ...there?.values, [pg.key]: seen.width })
    }
    return on ? { ...s, version: on } : s
  }, [params, clock])
  const key = `studio:${params.id}:drafts`
  const [drafts, setDrafts] = useState<Draft[]>(() => { try { const d = JSON.parse(localStorage.getItem(key) ?? '[]'); return Array.isArray(d) ? d.filter((x) => x && typeof x.text === 'string' && x.text.trim()) : [] } catch { return [] } })
  useEffect(() => { try { drafts.length ? localStorage.setItem(key, JSON.stringify(drafts)) : localStorage.removeItem(key) } catch { /* private mode: drafts last for the visit */ } }, [drafts, key])
  const [sent, setSent] = useState<StudioNote[]>([])
  const [online, setOnline] = useState(false)
  useEffect(() => {
    let live = true
    findNotesEndpoint().then((u) => { if (live) setOnline(!!u) })
    const off = watchNotes((all) => setSent(all.filter((n) => n.kind === 'comment' && n.snapshot.tool === params.id)))
    return () => { live = false; off() }
  }, [params])

  /* a link that carries a client's comments: take them in as drafts, then clean the address */
  useEffect(() => {
    const take = () => {
      const { comments: got, url } = unpackComments(location.href)
      if (url !== location.href) history.replaceState(null, '', url)
      if (!got.length) return
      const fresh = got.map((c, i): Draft => ({ id: `client-${Date.now().toString(36)}-${i}`, text: c.s, target: c.t, x: c.x, y: c.y, from: 'client', snapshot: snap(c.v, c.w && c.h ? { width: c.w, height: c.h } : undefined) }))
      setDrafts((d) => [...d, ...fresh.filter((c) => !d.some((x) => x.from === 'client' && x.target === c.target && x.text === c.text && x.snapshot.version?.name === c.snapshot.version?.name && x.snapshot.view.page === c.snapshot.view.page))])
      shellToast(`${got.length} ${got.length === 1 ? 'comment' : 'comments'} from your client, added as ${got.length === 1 ? 'a draft' : 'drafts'}`)
    }
    take()
    window.addEventListener('hashchange', take)
    return () => window.removeEventListener('hashchange', take)
  }, [snap])

  /* where each drafted note's target lives in the code: looked up once, in the background */
  const tried = useRef(new Set<string>())
  useEffect(() => {
    for (const d of drafts) {
      if (d.source || tried.current.has(d.id)) continue
      const el = document.querySelector(`.rk-canvas [data-layer="${CSS.escape(d.target)}"]`)
      if (!el) continue
      tried.current.add(d.id)
      locateElement(el).then((source) => { if (source) setDrafts((all) => all.map((x) => (x.id === d.id ? { ...x, source } : x))) })
    }
  }, [drafts])

  const notes = useMemo<NoteView[]>(() => {
    const old = [...sent].sort((a, b) => a.snapshot.at.localeCompare(b.snapshot.at)).map((n): Omit<NoteView, 'n'> => ({
      key: n.id, sentId: n.id, text: n.text ?? '', target: n.anchor?.on === 'artboard' ? n.anchor.target : undefined, source: n.anchor?.on === 'artboard' ? n.anchor.source : undefined, replies: n.replies, snapshot: n.snapshot,
      status: n.status === 'done' ? 'done' : noteTurn(n) === 'person' ? 'answered' : 'sent',
    }))
    const fresh = drafts.map((d): Omit<NoteView, 'n'> => ({ key: d.id, text: d.text, target: d.target, status: 'draft', from: d.from, source: d.source, replies: [], snapshot: d.snapshot }))
    return [...old, ...fresh].map((v, i) => ({ ...v, n: i + 1 }))
  }, [sent, drafts])

  const add = useCallback((target: string, at: { x: number; y: number }, from?: 'client') => {
    const id = `draft-${Date.now().toString(36)}`
    setDrafts((d) => [...d, { id, text: '', target, ...at, from, snapshot: snap() }])
    return id
  }, [snap])
  const write = useCallback((id: string, text: string) => setDrafts((d) => d.map((x) => (x.id === id ? { ...x, text } : x))), [])
  const drop = useCallback((id: string) => setDrafts((d) => d.filter((x) => x.id !== id)), [])
  const close = useCallback((sentId: string, done: boolean) => { setNoteStatus(sentId, done ? 'done' : 'open').then(refreshNotes, () => shellToast('Couldn’t reach the notes server')) }, [])

  const ready = drafts.filter((d) => d.text.trim())
  const send = useCallback(async () => {
    if (!ready.length) return
    const inputs = ready.map((d) => ({ kind: 'comment' as const, text: d.from === 'client' ? `(from the client) ${d.text}` : d.text, anchor: { on: 'artboard' as const, x: d.x, y: d.y, target: d.target, ...(d.source ? { source: d.source } : {}) }, snapshot: d.snapshot }))
    if (online) {
      try { for (const i of inputs) await sendNote(i) } catch { return shellToast('Couldn’t reach the notes server. Nothing was lost.') }
      refreshNotes()
      shellToast(`${inputs.length} ${inputs.length === 1 ? 'note' : 'notes'} sent to the agent`)
    } else {
      const where = (a: typeof inputs[number]['anchor']) => `${a.target}${a.source?.file ? ` (${a.source.file}${a.source.line != null ? `:${a.source.line}` : ''})` : ''}`
      const ok = await copyText(inputs.map((i, n) => `${n + 1}. On ${where(i.anchor)}\n${formatNotePrompt(i)}`).join('\n'))
      shellToast(ok ? 'Copied as a prompt: paste it to your agent' : 'Couldn’t copy. Is the page focused?')
      if (!ok) return
    }
    setDrafts((d) => d.filter((x) => !ready.includes(x)))
  }, [ready, online])

  /** the client's comments packed into a link for the designer. It opens the tool, not the client view */
  const mine = drafts.filter((d) => d.from === 'client' && d.text.trim())
  const clientLink = useCallback(() => {
    return packComments(params.shareURL(), mine.map((d) => ({ t: d.target, x: d.x, y: d.y, s: d.text, v: d.snapshot.version?.name, ...(d.snapshot.view.page ? { w: d.snapshot.view.width, h: d.snapshot.view.height } : {}) })))
  }, [mine, params])

  return { notes, drafts, add, write, drop, close, send, clientLink, clientCount: mine.length, ready: ready.length, online, usualSize: page?.usual, agentBusy: sent.some((n) => noteTurn(n) === 'agent'), open: notes.filter((n) => n.status !== 'done').length }
}
export type NoteQueue = ReturnType<typeof useNoteQueue>

/** The agent's mark: a filled four-point spark with pinched sides, so it reads as a star at 11px and never as a plus. */
export function AgentMark() {
  return <svg className="rk-i rk-spark" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M12 2C12.6 8.2 15.8 11.4 22 12C15.8 12.6 12.6 15.8 12 22C11.4 15.8 8.2 12.6 2 12C8.2 11.4 11.4 8.2 12 2Z" /></svg>
}

/** how many values had been changed by hand: from the version it names, or from the defaults */
const changes = (s: StudioSnapshot) => (s.version ? s.version.tuned?.length ?? 0 : Object.keys(s.changed).length)

export function NotesPanel({ queue, labelFor, active, onOpen, editing, onEdit }: {
  queue: NoteQueue
  /** "Pay · Total" for a target id */
  labelFor: (target: string) => string
  active: string | null
  onOpen: (n: NoteView) => void
  editing: string | null
  onEdit: (key: string | null) => void
}) {
  return (
    <>
      <PanelHead><span>Notes</span><Crumb>{queue.open} open</Crumb></PanelHead>
      {queue.notes.length === 0 && <div className="rk-empty">Press C, then click anything in the prototype. Notes queue here and go to the agent together.</div>}
      <div className="rk-notes">
        {queue.notes.map((n) => (
          <div key={n.key} className={n.key === active ? 'rk-note rk-on' : 'rk-note'} data-status={n.status} role="button" tabIndex={0}
            onClick={(e) => { if ((e.target as HTMLElement).tagName !== 'TEXTAREA' && (e.target as HTMLElement).tagName !== 'BUTTON') onOpen(n) }}
            onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) onOpen(n) }}>
            <span className="rk-num">{n.n}</span>
            <div>
              <div className="rk-who">{n.from === 'client' ? <>Client</> : <>You</>}{n.status === 'draft' && <small> · draft</small>}</div>
              {n.status === 'draft' && (editing === n.key || !n.text)
                ? <textarea rows={2} autoFocus placeholder="What should change?" defaultValue={n.text}
                    onBlur={(e) => { const v = e.currentTarget.value.trim(); if (v) queue.write(n.key, v); else queue.drop(n.key); onEdit(null) }}
                    onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.currentTarget.blur() } if (e.key === 'Escape') { e.currentTarget.value = n.text; e.currentTarget.blur() } }} />
                : <p onDoubleClick={() => n.status === 'draft' && onEdit(n.key)}>{n.text}</p>}
              <div className="rk-meta">
                {n.target && <span>{[n.snapshot.version?.name, labelFor(n.target), n.snapshot.view.page !== queue.usualSize && n.snapshot.view.page].filter(Boolean).join(' · ')}</span>}
                {n.snapshot.t !== undefined && <span className="rk-tag rk-mono">{(n.snapshot.t / 1000).toFixed(2)}s</span>}
                {changes(n.snapshot) > 0 && <span className="rk-tag rk-mono">{changes(n.snapshot)} changed</span>}
                {sourceLabel(n.source) && <span className="rk-tag rk-mono" title={n.source?.file ? `${n.source.file}${n.source.line != null ? `:${n.source.line}` : ''}` : undefined}>{sourceLabel(n.source)}</span>}
                {n.status === 'sent' && <span>Sent</span>}
              </div>
              {n.status === 'draft' && n.text && editing !== n.key && <div className="rk-meta"><button className="rk-link" onClick={() => onEdit(n.key)}>Edit</button><button className="rk-link" onClick={() => queue.drop(n.key)}>Remove</button></div>}
              {n.replies.map((r, i) => (
                <div className="rk-reply" key={i}><b>{r.from === 'agent' ? <><AgentMark />Agent</> : 'You'}</b>{r.text}</div>
              ))}
              {n.sentId && n.status !== 'sent' && <div className="rk-meta"><button className="rk-link" onClick={() => queue.close(n.sentId!, n.status !== 'done')}>{n.status === 'done' ? 'Reopen' : 'Mark done'}</button></div>}
            </div>
          </div>
        ))}
      </div>
      <div className="rk-nfoot">
        <span>{queue.agentBusy ? 'Agent has notes to answer' : queue.ready ? `${queue.ready} ready to send` : 'Nothing to send'}</span>
        <button className="rk-btn" disabled={!queue.ready} onClick={queue.send}><Send className="rk-i" />{queue.online ? 'Send to agent' : 'Copy for agent'}</button>
      </div>
    </>
  )
}

/** Numbered pins over the canvas, one per note whose target is on screen. On the board a note is pinned to its own
    version's tile; elsewhere one about a version that isn't open (`apart`) is left out. */
export function Pins({ notes, active, onPick, apart }: { notes: NoteView[]; active: string | null; onPick: (n: NoteView) => void; apart?: (version: string | undefined) => boolean }) {
  const root = useShellRoot()
  const [pos, setPos] = useState<Record<string, { x: number; y: number }>>({})
  const measure = useCallback(() => {
    const canvas = root?.querySelector<HTMLElement>('.rk-canvas')
    if (!canvas) return
    const c = canvas.getBoundingClientRect(), board = canvas.querySelector('.rk-board')
    const next: Record<string, { x: number; y: number }> = {}
    for (const n of notes) {
      if (!n.target) continue
      const on = n.snapshot.version?.name
      if (!board && apart?.(on)) continue
      const within = board ? (on && board.querySelector(`[data-version="${CSS.escape(on)}"]`)) || board.querySelector('.rk-tile[data-current]') : canvas
      const el = within?.querySelector<HTMLElement>(`[data-layer="${CSS.escape(n.target)}"]`)
      if (!el?.getClientRects().length) continue   // not drawn (offsetParent would also leave out every svg)
      const r = el.getBoundingClientRect(), f = el.closest('.rk-page-in')?.getBoundingClientRect()
      if (f && (r.bottom < f.top + 4 || r.top > f.bottom - 4)) continue   // scrolled out of the page's frame
      next[n.key] = { x: Math.round(Math.min(r.right - c.left + 12, c.width - 14)), y: Math.round(Math.max(r.top, f?.top ?? r.top, c.top + 14) - c.top) }
    }
    setPos((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next))
  }, [root, notes, apart])
  useLayoutEffect(measure)
  useEffect(() => { window.addEventListener(LAYOUT_EVENT, measure); return () => window.removeEventListener(LAYOUT_EVENT, measure) }, [measure])
  return (
    <div className="rk-pins">
      {notes.map((n) => pos[n.key] && (
        <button key={n.key} className={n.key === active ? 'rk-pin rk-on' : 'rk-pin'} data-status={n.status} style={{ left: pos[n.key].x, top: pos[n.key].y }}
          aria-label={`Note ${n.n}`} onClick={(e) => { e.stopPropagation(); onPick(n) }}>{n.n}</button>
      ))}
    </div>
  )
}

/** A small box at the click, for writing a note without the Notes tab (the client view). */
export function Composer({ at, initial = '', placeholder = 'Leave a comment', onDone }: { at: { x: number; y: number }; initial?: string; placeholder?: string; onDone: (text: string | null) => void }) {
  const done = useRef(false)
  const finish = (text: string | null) => { if (done.current) return; done.current = true; onDone(text && text.trim() ? text.trim() : null) }
  return (
    <div className="rk-pop rk-cmp" style={{ left: at.x, top: at.y }}>
      <textarea rows={2} autoFocus defaultValue={initial} placeholder={placeholder} onBlur={(e) => finish(e.currentTarget.value)}
        onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); finish(e.currentTarget.value) } if (e.key === 'Escape') finish(null) }} />
    </div>
  )
}

/** where a client's comment box goes: beside the spot, and whole on the canvas, above the bar */
const boxAt = (x: number, y: number, canvas: Element) => ({ x: Math.max(8, Math.min(x, canvas.clientWidth - 264)), y: Math.max(8, Math.min(y, canvas.clientHeight - 132)) })

export function Presence({ agentBusy, children }: { agentBusy?: boolean; children?: ReactNode }) {
  return <>{children}<span className="rk-av rk-agent" data-busy={agentBusy || undefined} title={agentBusy ? 'The agent has notes to answer' : 'Agent'}><AgentMark /></span></>
}

/**
 * Notes for a tool, in one hook: the queue, the pins, the box a client writes in, and the Notes panel.
 *
 *   const notes = useNotes(params, { picks, clock, client, tool, onTool: setTool, showPins: mode === 'notes', labelFor, onGo })
 *   modes: [… { id: 'notes', label: 'Notes', badge: notes.open, panel: notes.panel }]
 *   <Shell … presence={<Presence agentBusy={notes.agentBusy} />} clientAction={notes.clientAction} overlay={notes.overlay}
 *     onCanvasClick={(e, at) => { if (notes.click(e, at)) return; … }} />
 */
export function useNotes(params: AnyParams, o: {
  /** the tool's versions: a note then says which one it was written on, shows only there, and opening it goes there */
  picks?: Picks
  clock?: { time(): number }
  /** a web page on the canvas (usePage): a note then says the size it was seen at, and opening it goes back to it */
  page?: PageView
  /** the present view: a client's comments stay drafts and leave by link */
  client: boolean
  /** the current tool, and how to change it: notes are written with the tool whose id is 'comment' */
  tool: string
  onTool: (id: string) => void
  /** draw every open note's pin (the Notes tab is showing); the comment tool always draws them */
  showPins: boolean
  /** "Pay · Total" for a target id */
  labelFor: (target: string) => string
  /** bring a note's target into view and show the Notes tab (the designer opened one, or just wrote one) */
  onGo: (target: string | undefined) => void
  /** what the share sheet calls the link a client sends */
  title?: string
}) {
  const queue = useNoteQueue(params, o.clock, o.picks, o.page)
  const [active, setActive] = useState<string | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const [composer, setComposer] = useState<{ id: string; x: number; y: number; text?: string } | null>(null)
  const open = (n: NoteView) => {
    const on = n.snapshot.version?.name
    setActive(n.key)
    if (on && o.picks?.elsewhere(on)) o.picks.open(on, { here: true })
    o.picks?.setBoard(false)
    if (o.page && n.snapshot.view.page) {
      // a 412 px phone is shown at the phone's size: near enough, and it keeps the size menu's place
      const near = PAGE_SIZES.find((s) => s.label === n.snapshot.view.page)
      o.page.show(near?.width ?? n.snapshot.view.width)
    }
    o.onGo(n.target)
    // once the piece is drawn at that size
    requestAnimationFrame(() => requestAnimationFrame(() => revealPiece(document.querySelector('.rk-canvas'), n.target)))
  }

  /** a click on the canvas: with the comment tool on something with data-layer it starts a note. True if it did. */
  const click = (e: { target: EventTarget | null; clientX: number; clientY: number; currentTarget: Element }, at: { x: number; y: number }) => {
    const el = o.tool === 'comment' ? (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-layer]') : null
    if (!el?.dataset.layer) return false
    const r = el.getBoundingClientRect()
    const id = queue.add(el.dataset.layer, { x: +((e.clientX - r.left) / r.width).toFixed(3), y: +((e.clientY - r.top) / r.height).toFixed(3) }, o.client ? 'client' : undefined)
    if (o.client) setComposer({ id, ...boxAt(at.x + 16, at.y - 12, e.currentTarget) })
    else { setActive(id); setEditing(id); o.onTool('select'); o.onGo(el.dataset.layer) }
    return true
  }

  const mine = queue.notes.filter((n) => n.status === 'draft' && n.from === 'client')
  const reopen = (n: NoteView) => {
    const canvas = document.querySelector('.rk-canvas'), c = canvas?.getBoundingClientRect()
    const b = n.target ? document.querySelector(`.rk-canvas [data-layer="${CSS.escape(n.target)}"]`)?.getBoundingClientRect() : undefined
    if (canvas && c) setComposer({ id: n.key, text: n.text, ...boxAt((b?.right ?? c.left) - c.left + 28, (b?.top ?? c.top) - c.top, canvas) })
  }
  const send = async () => {
    const url = queue.clientLink()
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      try { await navigator.share({ title: o.title ? `Comments on ${o.title}` : 'Comments', url }); return } catch (err) { if ((err as Error)?.name === 'AbortError') return }
    }
    shellToast((await copyText(url)) ? 'Link copied. Send it to your designer.' : 'Couldn’t copy. Is the page focused?')
  }

  return {
    queue,
    open: queue.open,
    agentBusy: queue.agentBusy,
    click,
    overlay: <>
      {o.client
        ? <Pins notes={mine} active={composer?.id ?? null} onPick={reopen} apart={o.picks?.elsewhere} />
        : (o.tool === 'comment' || o.showPins) && <Pins notes={queue.notes.filter((n) => n.status !== 'done')} active={active} onPick={open} apart={o.picks?.elsewhere} />}
      {composer && <Composer key={composer.id} at={composer} initial={composer.text} onDone={(text) => { if (text) queue.write(composer.id, text); else queue.drop(composer.id); setComposer(null) }} />}
    </>,
    panel: <NotesPanel queue={queue} labelFor={o.labelFor} active={active} onOpen={open} editing={editing} onEdit={setEditing} />,
    /** for Shell's clientAction: appears once the client has written something */
    clientAction: o.client && queue.clientCount ? { label: `Send ${queue.clientCount} ${queue.clientCount === 1 ? 'comment' : 'comments'}`, onSelect: send } : undefined,
  }
}
