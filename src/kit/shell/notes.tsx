/* Notes: point, note, batch, send. A note is pinned to a thing on the canvas (anything with data-layer) and records
   the state it was written on (values, screen, time). Notes queue up as drafts and go to the agent as one batch,
   through the same notes server and files as before (.rueca/notes). With no server they leave as a prompt. */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Send, Sparkle } from 'lucide-react'
import type { AnyParams } from '../core/params'
import { copyText } from '../core/io'
import { captureSnapshot, findNotesEndpoint, formatNotePrompt, noteTurn, refreshNotes, sendNote, setNoteStatus, watchNotes, type NoteMessage, type StudioNote, type StudioSnapshot } from '../core/notes'
import { LAYOUT_EVENT, shellToast, useShellRoot } from './Shell'
import { PanelHead, Crumb } from './rows'

export interface Draft { id: string; text: string; target: string; x: number; y: number; snapshot: StudioSnapshot; from?: 'client' }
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
  sentId?: string
}

export function useNoteQueue(params: AnyParams, clock?: { time(): number }) {
  const [drafts, setDrafts] = useState<Draft[]>([])
  const [sent, setSent] = useState<StudioNote[]>([])
  const [online, setOnline] = useState(false)
  useEffect(() => {
    let live = true
    findNotesEndpoint().then((u) => { if (live) setOnline(!!u) })
    const off = watchNotes((all) => setSent(all.filter((n) => n.kind === 'comment' && n.snapshot.tool === params.id)))
    return () => { live = false; off() }
  }, [params])

  const notes = useMemo<NoteView[]>(() => {
    const old = [...sent].sort((a, b) => a.snapshot.at.localeCompare(b.snapshot.at)).map((n): Omit<NoteView, 'n'> => ({
      key: n.id, sentId: n.id, text: n.text ?? '', target: n.anchor?.on === 'artboard' ? n.anchor.target : undefined, replies: n.replies, snapshot: n.snapshot,
      status: n.status === 'done' ? 'done' : noteTurn(n) === 'person' ? 'answered' : 'sent',
    }))
    const fresh = drafts.map((d): Omit<NoteView, 'n'> => ({ key: d.id, text: d.text, target: d.target, status: 'draft', from: d.from, replies: [], snapshot: d.snapshot }))
    return [...old, ...fresh].map((v, i) => ({ ...v, n: i + 1 }))
  }, [sent, drafts])

  const add = useCallback((target: string, at: { x: number; y: number }, from?: 'client') => {
    const id = `draft-${Date.now().toString(36)}`
    setDrafts((d) => [...d, { id, text: '', target, ...at, from, snapshot: captureSnapshot({ params, clock }) }])
    return id
  }, [params, clock])
  const write = useCallback((id: string, text: string) => setDrafts((d) => d.map((x) => (x.id === id ? { ...x, text } : x))), [])
  const drop = useCallback((id: string) => setDrafts((d) => d.filter((x) => x.id !== id)), [])
  const close = useCallback((sentId: string, done: boolean) => { setNoteStatus(sentId, done ? 'done' : 'open').then(refreshNotes, () => shellToast('Couldn’t reach the notes server')) }, [])

  const ready = drafts.filter((d) => d.text.trim())
  const send = useCallback(async () => {
    if (!ready.length) return
    const inputs = ready.map((d) => ({ kind: 'comment' as const, text: d.from === 'client' ? `(from the client) ${d.text}` : d.text, anchor: { on: 'artboard' as const, x: d.x, y: d.y, target: d.target }, snapshot: d.snapshot }))
    if (online) {
      try { for (const i of inputs) await sendNote(i) } catch { return shellToast('Couldn’t reach the notes server. Nothing was lost.') }
      refreshNotes()
      shellToast(`${inputs.length} ${inputs.length === 1 ? 'note' : 'notes'} sent to the agent`)
    } else {
      const ok = await copyText(inputs.map((i, n) => `${n + 1}. On ${i.anchor.target}\n${formatNotePrompt(i)}`).join('\n'))
      shellToast(ok ? 'Copied as a prompt: paste it to your agent' : 'Couldn’t copy. Is the page focused?')
      if (!ok) return
    }
    setDrafts((d) => d.filter((x) => !ready.includes(x)))
  }, [ready, online])

  return { notes, drafts, add, write, drop, close, send, ready: ready.length, online, agentBusy: sent.some((n) => noteTurn(n) === 'agent'), open: notes.filter((n) => n.status !== 'done').length }
}
export type NoteQueue = ReturnType<typeof useNoteQueue>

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
                {n.target && <span>{labelFor(n.target)}</span>}
                {n.snapshot.t !== undefined && <span className="rk-tag rk-mono">{(n.snapshot.t / 1000).toFixed(2)}s</span>}
                {Object.keys(n.snapshot.changed).length > 0 && <span className="rk-tag rk-mono">{Object.keys(n.snapshot.changed).length} changed</span>}
                {n.status === 'sent' && <span>Sent</span>}
              </div>
              {n.replies.map((r, i) => (
                <div className="rk-reply" key={i}><b>{r.from === 'agent' ? <><Sparkle className="rk-i" />Agent</> : 'You'}</b>{r.text}</div>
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

/** Numbered pins over the canvas, one per note whose target is on screen. */
export function Pins({ notes, active, onPick }: { notes: NoteView[]; active: string | null; onPick: (n: NoteView) => void }) {
  const root = useShellRoot()
  const [pos, setPos] = useState<Record<string, { x: number; y: number }>>({})
  const measure = useCallback(() => {
    const canvas = root?.querySelector<HTMLElement>('.rk-canvas')
    if (!canvas) return
    const c = canvas.getBoundingClientRect()
    const next: Record<string, { x: number; y: number }> = {}
    for (const n of notes) {
      if (!n.target) continue
      const el = canvas.querySelector<HTMLElement>(`[data-layer="${CSS.escape(n.target)}"]`)
      if (!el || !el.offsetParent) continue
      const r = el.getBoundingClientRect()
      next[n.key] = { x: Math.round(r.right - c.left + 12), y: Math.round(r.top - c.top) }
    }
    setPos((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next))
  }, [root, notes])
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
export function Composer({ at, placeholder = 'Leave a comment', onDone }: { at: { x: number; y: number }; placeholder?: string; onDone: (text: string | null) => void }) {
  const done = useRef(false)
  const finish = (text: string | null) => { if (done.current) return; done.current = true; onDone(text && text.trim() ? text.trim() : null) }
  return (
    <div className="rk-pop rk-cmp" style={{ left: at.x, top: at.y }}>
      <textarea rows={2} autoFocus placeholder={placeholder} onBlur={(e) => finish(e.currentTarget.value)}
        onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); finish(e.currentTarget.value) } if (e.key === 'Escape') finish(null) }} />
    </div>
  )
}

export function Presence({ agentBusy, children }: { agentBusy?: boolean; children?: ReactNode }) {
  return <>{children}<span className="rk-av rk-agent" data-busy={agentBusy || undefined} title={agentBusy ? 'The agent has notes to answer' : 'Agent'}><Sparkle className="rk-i" /></span></>
}
