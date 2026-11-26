/* App prototype: the first tool on the new shell. The artifact is screens.tsx; this file is the harness.
   Everything that can be tuned is one line in a schema, so it gets undo, a share link, persistence and a place in
   every note for free. */
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { CircleDot, Eye, Link, List, MessageCircle, MousePointer2, RectangleHorizontal, Redo2, RotateCcw, Square, Type, Undo2, Workflow } from 'lucide-react'
import { bindItem, clientLink, copyText, createClock, createItemParams, createParams, defineSchema, folder, p, useClientMode, useHistoryHotkeys, useHotkeys, useValues } from '@kit'
import { Composer, Controls, Crumb, IconButton, MotionDock, NavItem, NavSection, NotesPanel, PanelHead, Pins, Presence, Shell, shellToast, useNoteQueue, type NoteView } from '@kit/shell'
import { Device, LAYERS, ProtoCtx, SCREENS, screenOf, type LayerKind, type LayerProps } from './screens'
import './proto.css'

type Bezier = [number, number, number, number]
const FEELS: Record<string, { label: string; hint: string; dur: number; ease: Bezier }> = {
  snappy: { label: 'Snappy', hint: 'Quick, no fuss', dur: 220, ease: [0.2, 0, 0, 1] },
  smooth: { label: 'Smooth', hint: 'The default', dur: 360, ease: [0.4, 0, 0.2, 1] },
  gentle: { label: 'Gentle', hint: 'Slow settle', dur: 620, ease: [0.25, 0.1, 0.25, 1] },
  bouncy: { label: 'Bouncy', hint: 'Overshoots', dur: 480, ease: [0.34, 1.56, 0.64, 1] },
}
const curveIcon = ([a, b, c, d]: Bezier) => function Curve({ size = 26, strokeWidth = 1.75 }: { size?: number; strokeWidth?: number }) {
  return <svg width={size} height={size} viewBox="-3 -9 30 36" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" aria-hidden><path d={`M0 24C${a * 24} ${24 - b * 24} ${c * 24} ${24 - d * 24} 24 0`} /></svg>
}

const schema = defineSchema({
  device: folder('Device', {
    frame: p.select('phone', [{ value: 'phone', label: 'Phone' }, { value: 'web', label: 'Web' }], { hint: 'The frame the prototype sits in.' }),
    appearance: p.select('light', [{ value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }], { hint: 'The app’s own theme, not the tool’s.' }),
  }),
  style: folder('Style', {
    accent: p.select('#1b1b1a', [
      { value: '#1b1b1a', label: 'Ink' }, { value: '#2d6bff', label: 'Blue' }, { value: '#e2511c', label: 'Orange' }, { value: '#1f8a5b', label: 'Green' }, { value: '#7a4dd8', label: 'Violet' },
    ].map((o) => ({ ...o, swatch: o.value })), { hint: 'Buttons, selected options and the card.' }),
    radius: p.number(14, { min: 0, max: 28, step: 1, unit: 'px', label: 'Corner radius', hint: 'Cards, buttons and thumbnails.' }),
    gap: p.number(16, { min: 8, max: 24, step: 1, unit: 'px', label: 'Spacing', hint: 'The space between blocks and at the screen edge.' }),
    scale: p.number(1, { min: 0.9, max: 1.15, step: 0.01, unit: '×', label: 'Type size', hint: 'Scales every text size together.' }),
  }),
  feel: folder('Feel', {
    feel: p.select('smooth', Object.entries(FEELS).map(([value, f]) => ({ value, label: f.label, hint: f.hint, icon: curveIcon(f.ease) })), { display: 'tiles', hint: 'How a screen’s pieces arrive.' }),
  }),
  timing: folder('Timing', {
    dur: p.number(360, { min: 100, max: 1200, step: 10, unit: 'ms', label: 'Duration', hint: 'How long each piece takes to arrive.' }),
    stagger: p.number(60, { min: 0, max: 200, step: 5, unit: 'ms', hint: 'The delay between one piece and the next.' }),
    dist: p.number(16, { min: 0, max: 48, step: 1, unit: 'px', label: 'Travel', hint: 'How far each piece rises as it arrives.' }),
  }),
  // where you are and what was overridden: in the link and in every note, never drawn as rows
  doc: folder('Document', {
    screen: p.select('cart', SCREENS.map((s) => s.id)),
    layers: p.data<Record<string, LayerProps>>({}),
  }),
})
const params = createParams(schema, { id: 'checkout', version: 1 })
const clock = createClock({ duration: 1200, mode: 'loop', playing: false })

/** the rows one layer gets; its defaults are that layer's own, so "changed" means changed from how it was built */
const layerSchema = (id: string, gap: number) => {
  const base = LAYERS[id]
  return base.kind === 'button'
    ? defineSchema({
        button: folder('Button', {
          label: p.text(base.label ?? '', { hint: 'The words on the button.' }),
          h: p.number(52, { min: 40, max: 64, step: 1, unit: 'px', label: 'Height' }),
          pill: p.boolean(false, { label: 'Pill shape', hint: 'Fully rounded ends, whatever the corner radius.' }),
        }),
        press: folder('Press', { press: p.number(0.97, { min: 0.9, max: 1, step: 0.01, unit: '×', label: 'Scale when pressed', hint: 'Press the button in the prototype to feel it.' }) }),
      })
    : defineSchema({
        layer: folder('Layer', {
          on: p.boolean(true, { label: 'Visible' }),
          card: p.boolean(!!base.card, { label: 'Card background' }),
          pad: p.number(base.card ? gap : 0, { min: 0, max: 28, step: 1, unit: 'px', label: 'Padding' }),
        }),
      })
}

const KIND_ICON: Record<LayerKind, typeof Type> = { text: Type, list: List, card: Square, button: RectangleHorizontal, badge: CircleDot }
const setScreen = (id: string) => params.replace({ screen: id }, { history: false })

export default function Checkout() {
  const v = useValues(params)
  // a phone gets the client view; a narrow desktop window keeps the tool (its left column folds away first)
  const { client, forced, setClient } = useClientMode({ narrow: '(max-width: 560px), (max-height: 500px) and (pointer: coarse)' })
  const [mode, setMode] = useState('tweak')
  const [tool, setTool] = useState('select')
  const [sel, setSel] = useState<string | null>(null)
  const [flow, setFlow] = useState(false)
  const [noteOn, setNoteOn] = useState<string | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const [composer, setComposer] = useState<{ id: string; x: number; y: number; text?: string } | null>(null)
  const proto = useRef<HTMLDivElement>(null)
  const queue = useNoteQueue(params, clock)
  useHistoryHotkeys(params)

  const screen = SCREENS.find((s) => s.id === v.screen) ?? SCREENS[0]
  const selected = sel && screenOf(sel) === screen ? sel : null
  const showFlow = flow && mode !== 'motion' && !client

  useHotkeys({ f: { run: () => { if (client) return; setFlow(!showFlow); if (mode === 'motion') setMode('tweak') }, label: 'Flow map', group: 'View' } }, [client, showFlow, mode])

  /* the selected layer's rows: a small store bound to its entry in the document */
  const item = useMemo(() => (selected ? createItemParams(layerSchema(selected, params.values().gap), selected) : null), [selected])
  useEffect(() => {
    if (!item || !selected) return
    return bindItem(item, {
      read: () => ({ ...params.values().layers[selected] }),
      write: () => {
        const { [selected]: _old, ...rest } = params.values().layers
        const mine = item.toJSON({ changedOnly: true }) as LayerProps
        params.setValue('layers', Object.keys(mine).length ? { ...rest, [selected]: mine } : rest, { commit: false })
      },
      commit: (label) => params.commit(label ? `${LAYERS[selected].name}: ${label}` : undefined),
      subscribe: (fn) => params.subscribe(fn),
    })
  }, [item, selected])

  /* motion: the lanes and the animation come from the same four numbers */
  const total = (screen.layers.length - 1) * v.stagger + v.dur
  const lanes = screen.layers.map((l, i) => ({ id: l.id, label: l.name, start: i * v.stagger, end: i * v.stagger + v.dur }))
  useEffect(() => {
    if (mode !== 'motion') return
    const els = screen.layers.map((l) => proto.current?.querySelector<HTMLElement>(`[data-layer="${l.id}"]`)).filter((e): e is HTMLElement => !!e)
    const anims = els.map((el, i) => {
      const a = el.animate([{ opacity: 0, transform: `translateY(${v.dist}px)` }, { opacity: 1, transform: 'none' }], { duration: v.dur, delay: i * v.stagger, easing: `cubic-bezier(${FEELS[v.feel].ease.join(',')})`, fill: 'both' })
      a.pause()
      return a
    })
    clock.setState({ duration: total + 500 })
    const off = clock.onTick((t) => { const at = Math.min(t, total); for (const a of anims) a.currentTime = at })
    return () => { off(); anims.forEach((a) => a.cancel()) }
  }, [mode, screen, v.dur, v.stagger, v.dist, v.feel, total])
  useEffect(() => { if (mode === 'motion') { clock.pause(); clock.seek(total) } else clock.pause() }, [mode, screen]) // eslint-disable-line react-hooks/exhaustive-deps

  const openNote = (n: NoteView) => {
    const s = n.target && screenOf(n.target)
    if (s) setScreen(s.id)
    setFlow(false); setNoteOn(n.key); if (!client) setMode('notes')
  }
  /* the client's side of the loop: their comments leave as a link, no account and no server */
  const sendToDesigner = async () => {
    const url = queue.clientLink()
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      try { await navigator.share({ title: 'Comments on Checkout', url }); return } catch (e) { if ((e as Error)?.name === 'AbortError') return }
    }
    shellToast((await copyText(url)) ? 'Link copied. Send it to your designer.' : 'Couldn’t copy. Is the page focused?')
  }
  const mine = queue.notes.filter((n) => n.status === 'draft' && n.from === 'client')
  const labelFor = (target: string) => `${screenOf(target)?.name ?? ''} · ${LAYERS[target]?.name ?? target}`
  const copyLink = async (url: string, what: string) => shellToast((await copyText(url)) ? `${what} copied` : 'Couldn’t copy. Is the page focused?')

  return (
    <Shell
      name="Checkout"
      fileMenu={[
        { label: 'Undo', icon: <Undo2 className="rk-i" />, kbd: '⌘Z', onSelect: () => params.undo() },
        { label: 'Redo', icon: <Redo2 className="rk-i" />, kbd: '⇧⌘Z', onSelect: () => params.redo() },
        'separator',
        { label: 'Reset all values', icon: <RotateCcw className="rk-i" />, onSelect: () => { const at = params.values().screen; params.reset(); setScreen(at) } },
      ]}
      nav={<>
        <NavSection title="Screens" actions={<IconButton small label="Flow map  F" pressed={showFlow} onClick={() => { setFlow(!showFlow); if (mode === 'motion') setMode('tweak') }}><Workflow className="rk-i" /></IconButton>}>
          {SCREENS.map((s, i) => (
            <NavItem key={s.id} index={i + 1} current={s.id === screen.id} count={queue.notes.filter((n) => n.status !== 'done' && n.target && screenOf(n.target) === s).length}
              onClick={() => { setScreen(s.id); setSel(null) }} onDoubleClick={() => setFlow(false)}>{s.name}</NavItem>
          ))}
        </NavSection>
        <NavSection title="Layers" grow>
          {screen.layers.map((l) => { const I = KIND_ICON[l.kind]; return (
            <NavItem key={l.id} icon={<I className="rk-i" />} selected={l.id === selected} onClick={() => { setSel(l.id); setFlow(false); if (mode === 'notes') setMode('tweak') }}>{l.name}</NavItem>
          ) })}
        </NavSection>
      </>}
      modes={[
        { id: 'tweak', label: 'Tweak', panel: selected && item
          ? <><PanelHead><Crumb onClick={() => setSel(null)}>{screen.name}</Crumb><Crumb>/</Crumb><span>{LAYERS[selected].name}</span></PanelHead><Controls params={item} /></>
          : <><PanelHead><span>{screen.name}</span><Crumb>screen</Crumb></PanelHead><Controls params={params} folders={['device', 'style']} /></> },
        { id: 'motion', label: 'Motion',
          panel: <><PanelHead><span>{screen.name}</span><Crumb>enters</Crumb></PanelHead>
            <Controls params={params} folders={['feel', 'timing']} also={(k, val) => { if (k === 'feel') { requestAnimationFrame(() => clock.replay()); return { dur: FEELS[val as string].dur } } }} /></>,
          dock: <MotionDock clock={clock} lanes={lanes} total={total} caption={`${FEELS[v.feel].label} · ${screen.name}`} /> },
        { id: 'notes', label: 'Notes', badge: queue.open,
          panel: <NotesPanel queue={queue} labelFor={labelFor} active={noteOn} onOpen={openNote} editing={editing} onEdit={setEditing} /> },
      ]}
      mode={mode}
      onMode={(m) => { setMode(m); if (m === 'motion') setFlow(false) }}
      tools={[
        { id: 'select', label: 'Select', icon: <MousePointer2 className="rk-i" />, hotkey: 'v' },
        { id: 'comment', label: 'Comment', icon: <MessageCircle className="rk-i" />, hotkey: 'c', client: true },
      ]}
      tool={tool}
      onTool={setTool}
      presence={<Presence agentBusy={queue.agentBusy} />}
      shareMenu={[
        { label: 'Copy link', icon: <Link className="rk-i" />, onSelect: () => copyLink(params.shareURL(), 'Link to this screen and these values') },
        { label: 'Copy client link', icon: <Eye className="rk-i" />, onSelect: () => copyLink(clientLink(params), 'Client link') },
      ]}
      viewMenu={[{ label: showFlow ? 'Back to one screen' : 'Show the whole flow', kbd: 'F', onSelect: () => setFlow(!showFlow) }]}
      present={client}
      onPresent={(on) => { setClient(on); setTool('select'); setSel(null) }}
      locked={forced}
      clientAction={client && queue.clientCount ? { label: `Send ${queue.clientCount} ${queue.clientCount === 1 ? 'comment' : 'comments'}`, onSelect: sendToDesigner } : undefined}
      commands={[
        ...SCREENS.map((s) => ({ label: `Go to ${s.name}`, run: () => { setScreen(s.id); setSel(null); setFlow(false) } })),
        { label: 'Show the whole flow', run: () => { setFlow(true); if (mode === 'motion') setMode('tweak') } },
        { label: 'Comment', run: () => setTool('comment') },
        { label: 'Copy link', run: () => copyLink(params.shareURL(), 'Link') },
        { label: 'Undo', run: () => params.undo() },
      ]}
      onEscape={() => { if (selected) { setSel(null); return true } if (showFlow) { setFlow(false); return true } }}
      overlay={<>
        {client
          ? <Pins notes={mine} active={composer?.id ?? null} onPick={(n) => { const b = document.querySelector<HTMLElement>(`.rk-canvas [data-layer="${n.target}"]`)?.getBoundingClientRect(), c = document.querySelector('.rk-canvas')!.getBoundingClientRect(); setComposer({ id: n.key, text: n.text, x: Math.min((b?.right ?? c.left) - c.left + 28, c.width - 264), y: (b?.top ?? c.top) - c.top }) }} />
          : (tool === 'comment' || mode === 'notes') && <Pins notes={queue.notes.filter((n) => n.status !== 'done')} active={noteOn} onPick={openNote} />}
        {composer && <Composer key={composer.id} at={composer} initial={composer.text} onDone={(text) => { if (text) queue.write(composer.id, text); else queue.drop(composer.id); setComposer(null) }} />}
      </>}
      onCanvasClick={(e, at) => {
        const t = e.target as HTMLElement
        const layer = t.closest<HTMLElement>('[data-layer]')?.dataset.layer, wrap = t.closest<HTMLElement>('[data-s]')?.dataset.s
        if (showFlow) { if (wrap) { setScreen(wrap); setSel(null); if (e.detail > 1) setFlow(false) } return }
        if (tool === 'comment' && layer) {
          const r = t.closest<HTMLElement>('[data-layer]')!.getBoundingClientRect()
          const id = queue.add(layer, { x: +((e.clientX - r.left) / r.width).toFixed(3), y: +((e.clientY - r.top) / r.height).toFixed(3) }, client ? 'client' : undefined)
          if (client) return setComposer({ id, x: Math.min(at.x + 16, e.currentTarget.clientWidth - 264), y: at.y - 12 })
          setMode('notes'); setNoteOn(id); setEditing(id); setTool('select')
          return
        }
        if (client) { const go = t.closest<HTMLElement>('[data-go]')?.dataset.go; if (go) setScreen(go); return }
        if (tool === 'select') { setSel(layer ?? null); setNoteOn(null); if (layer && mode === 'notes') setMode('tweak') }
      }}
    >
      <ProtoCtx.Provider value={{ layers: v.layers, sel: client ? null : selected }}>
        <div className="ck" ref={proto} data-frame={v.frame} data-app={v.appearance} data-flow={showFlow || undefined}
          style={{ '--accent': v.accent, '--r': `${v.radius}px`, '--gap': `${v.gap}px`, '--ts': v.scale } as CSSProperties}>
          {SCREENS.map((s, i) => (
            <Wired key={s.id} last={i === SCREENS.length - 1} label={FEELS[v.feel].label.toLowerCase()}>
              <div className={s.id === screen.id ? 'ck-dwrap ck-on' : 'ck-dwrap'} data-s={s.id}>
                <div className="ck-dlabel">{i + 1} · {s.name}</div>
                <Device screen={s} on={s.id === screen.id} />
              </div>
            </Wired>
          ))}
        </div>
      </ProtoCtx.Provider>
    </Shell>
  )
}

/** a screen and the arrow to the next one (the arrow only shows on the flow map) */
function Wired({ children, last, label }: { children: React.ReactNode; last: boolean; label: string }) {
  return (
    <>
      {children}
      {!last && (
        <div className="ck-wire">
          <svg viewBox="0 0 72 12" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M2 6h66M63 1.5 68 6l-5 4.5" /></svg>
          <span className="rk-mono">{label}</span>
        </div>
      )}
    </>
  )
}
