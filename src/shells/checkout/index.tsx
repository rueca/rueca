/* App prototype: the first tool on the new shell. The artifact is screens.tsx; this file is the harness.
   Everything that can be tuned is one line in a schema, so it gets undo, a share link, persistence and a place in
   every note for free. */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { CircleDot, Eye, Link, List, MessageCircle, MousePointer2, RectangleHorizontal, Redo2, RotateCcw, Square, Type, Undo2, Workflow } from 'lucide-react'
import { Controls, Crumb, FlowStage, IconButton, MotionDock, NavItem, NavSection, PanelHead, PickActions, PickBoard, PickList, Presence, Section, SegRow, Shell, clientLink, copyText, createClock, createParams, defineFlow, defineSchema, folder, layoutFlow, p, shellToast, useClientMode, useFlowPlayer, useHistoryHotkeys, useHotkeys, useItemParams, useNotes, usePicks, useValues, type Arrive, type Tunings } from '@kit/shell'
import { Device, HOTSPOTS, LAYERS, ProtoCtx, SCREENS, screenOf, type LayerKind, type LayerProps } from './screens'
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
  flow: folder('Flow', {
    start: p.select('cart', SCREENS.map((s) => ({ value: s.id, label: s.name })), { label: 'Starts at', display: 'dropdown', hint: 'The first screen of the flow. The map is laid out from here.' }),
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
    arrive: p.data<Record<string, Arrive>>({}),
    tuned: p.data<Tunings>({}),
  }),
})
const params = createParams(schema, { id: 'checkout', version: 1 })
/* three directions to compare: each is the defaults with these values over them */
const LOOKS = [
  { name: 'Plain', values: {} },
  { name: 'Soft', values: { accent: '#7a4dd8', radius: 22, gap: 18 } },
  { name: 'Sharp', values: { accent: '#2d6bff', radius: 4, gap: 14 } },
]
type V = ReturnType<typeof params.values>
/** the artifact's wrapper: it reads its look from CSS variables and knows nothing about the shell */
const look = (v: V, sel: string | null, children: ReactNode) => (
  <ProtoCtx.Provider value={{ layers: v.layers, sel }}>
    <div className="ck" data-frame={v.frame} data-app={v.appearance} style={{ '--accent': v.accent, '--r': `${v.radius}px`, '--gap': `${v.gap}px`, '--ts': v.scale } as CSSProperties}>{children}</div>
  </ProtoCtx.Provider>
)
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
        tap: folder('On tap', {
          go: p.select(base.go ?? 'none', [...SCREENS.filter((s) => s !== screenOf(id)).map((s) => ({ value: s.id, label: s.name })), { value: 'none', label: 'Nowhere' }], { label: 'Goes to', display: 'dropdown', hint: 'Where this button leads. The flow map follows.' }),
        }),
      })
    : defineSchema({
        layer: folder('Layer', {
          on: p.boolean(true, { label: 'Visible' }),
          card: p.boolean(!!base.card, { label: 'Card background' }),
          pad: p.number(base.card ? gap : 0, { min: 0, max: 28, step: 1, unit: 'px', label: 'Padding' }),
        }),
      })
}

const ARRIVES: { value: Arrive; label: string; hint: string }[] = [
  { value: 'rise', label: 'Rise', hint: 'Its pieces arrive one after another.' }, { value: 'push', label: 'Push', hint: 'The screens slide, and slide back on the way back.' },
  { value: 'fade', label: 'Fade', hint: 'One screen fades into the next.' }, { value: 'none', label: 'None', hint: 'A straight cut.' },
]
const KIND_ICON: Record<LayerKind, typeof Type> = { text: Type, list: List, card: Square, button: RectangleHorizontal, badge: CircleDot }
const setScreen = (id: string) => params.replace({ screen: id }, { history: false })

export default function Checkout() {
  const v = useValues(params)
  // a phone gets the client view; a narrow desktop window keeps the tool (its left column folds away first)
  const { client, forced, setClient } = useClientMode()
  const [mode, setMode] = useState('tweak')
  const [tool, setTool] = useState('select')
  const [sel, setSel] = useState<string | null>(null)
  const [mapOn, setMap] = useState(false)
  const stage = useRef<HTMLDivElement>(null)
  useHistoryHotkeys(params)

  const screen = SCREENS.find((s) => s.id === v.screen) ?? SCREENS[0]
  const selected = sel && screenOf(sel) === screen ? sel : null
  /* versions: a pick holds the look (the Style rows, light or dark, each layer's own changes), not where you are
     looking or how it moves: those stay as they are when a version is opened */
  const picks = usePicks(params, {
    options: LOOKS, keys: ['appearance', 'accent', 'radius', 'gap', 'scale', 'layers'], where: ['screen'], playhead: mode === 'motion' && !client ? clock : null,
    onOpen: (pick) => { setSel(null); setMap(false); if (pick.t !== undefined) { picks.setBoard(false); setMode('motion') } },
  })
  const showBoard = picks.board && !client
  const showMap = mapOn && mode !== 'motion' && !client && !showBoard
  const toggleMap = () => { if (client) return; picks.setBoard(false); setMap(!showMap); if (mode === 'motion') setMode('tweak') }
  const toggleBoard = () => { if (!client) picks.setBoard(!showBoard) }
  useEffect(() => { if (picks.board) { setMap(false); setSel(null); setMode((m) => (m === 'motion' ? 'tweak' : m)) } }, [picks.board])
  useHotkeys({ f: { run: toggleMap, label: 'Flow map', group: 'View' } }, [client, showMap, mode])

  /* the selected layer's rows */
  const item = useItemParams(params, 'layers', selected, (id) => layerSchema(id, params.values().gap), (id) => LAYERS[id].name)

  /* the flow, declared once: every button that leads somewhere, plus the small hotspots. The map, the walkthrough
     and the motion all read this. */
  const flow = useMemo(() => defineFlow({
    start: v.start,
    screens: SCREENS.map(({ id, name }) => ({ id, name })),
    links: [
      ...SCREENS.flatMap((s) => s.layers.filter((l) => l.kind === 'button').map((l) => ({ from: s.id, on: l.id, to: v.layers[l.id]?.go ?? l.go ?? 'none', label: v.layers[l.id]?.label ?? l.label }))).filter((l) => l.to !== 'none'),
      ...HOTSPOTS.map((h) => ({ from: h.from, on: h.id, to: h.to, label: h.label })),
    ],
  }), [v.layers, v.start])
  const places = useMemo(() => layoutFlow(flow), [flow])
  const kind: Arrive = v.arrive[screen.id] ?? 'rise'
  const player = useFlowPlayer({
    flow, places, stage, screen: screen.id, onScreen: setScreen, clock, preview: mode === 'motion' && !client,
    arrive: (to) => ({ kind: v.arrive[to] ?? 'rise', dur: v.dur, stagger: v.stagger, dist: v.dist, ease: `cubic-bezier(${FEELS[v.feel].ease.join(',')})` }),
    pieces: (id) => (SCREENS.find((s) => s.id === id)?.layers ?? []).map((l) => ({ id: l.id, label: l.name })),
  })
  const cameName = SCREENS.find((s) => s.id === player.came)?.name
  const setArrive = (k: Arrive) => {
    const { [screen.id]: _old, ...rest } = v.arrive
    params.setValue('arrive', k === 'rise' ? rest : { ...rest, [screen.id]: k }, { label: `${screen.name} arrives` })
    requestAnimationFrame(() => clock.replay())
  }

  const notes = useNotes(params, {
    picks, clock, client, tool, onTool: setTool, showPins: mode === 'notes', title: 'Checkout',
    labelFor: (target) => `${screenOf(target)?.name ?? ''} · ${LAYERS[target]?.name ?? target}`,
    onGo: (target) => { const s = target && screenOf(target); if (s) setScreen(s.id); setMap(false); setMode('notes') },
  })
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
        <NavSection title="Screens" actions={<IconButton small label="Flow map  F" pressed={showMap} onClick={toggleMap}><Workflow className="rk-i" /></IconButton>}>
          {SCREENS.map((s, i) => (
            <NavItem key={s.id} index={i + 1} current={s.id === screen.id} count={notes.queue.notes.filter((n) => n.status !== 'done' && n.target && screenOf(n.target) === s).length}
              onClick={() => { setScreen(s.id); setSel(null) }} onDoubleClick={() => setMap(false)}>{s.name}</NavItem>
          ))}
        </NavSection>
        <NavSection title="Layers" grow>
          {screen.layers.map((l) => { const I = KIND_ICON[l.kind]; return (
            <NavItem key={l.id} icon={<I className="rk-i" />} selected={l.id === selected} onClick={() => { setSel(l.id); setMap(false); picks.setBoard(false); if (mode === 'notes') setMode('tweak') }}>{l.name}</NavItem>
          ) })}
        </NavSection>
        <NavSection title="Versions" actions={<PickActions picks={picks} />}><PickList picks={picks} /></NavSection>
      </>}
      modes={[
        { id: 'tweak', label: 'Tweak', panel: selected && item
          ? <><PanelHead><Crumb onClick={() => setSel(null)}>{screen.name}</Crumb><Crumb>/</Crumb><span>{LAYERS[selected].name}</span></PanelHead><Controls params={item} /></>
          : <><PanelHead><span>{screen.name}</span><Crumb>screen</Crumb></PanelHead><Controls params={params} folders={['device', 'style', 'flow']} /></> },
        { id: 'motion', label: 'Motion',
          panel: <><PanelHead><span>{screen.name}</span><Crumb>{cameName ? `after ${cameName}` : 'opens the flow'}</Crumb></PanelHead>
            <Section title="Arrives" changed={kind !== 'rise'} onReset={() => setArrive('rise')}>
              <SegRow bare label="Transition" hint={ARRIVES.find((a) => a.value === kind)?.hint} changed={kind !== 'rise'} value={kind} options={ARRIVES} onChange={setArrive} />
            </Section>
            <Controls params={params} folders={['feel', 'timing']} also={(k, val) => { if (k === 'feel') { requestAnimationFrame(() => clock.replay()); return { dur: FEELS[val as string].dur } } }} /></>,
          dock: <MotionDock clock={clock} lanes={player.lanes} total={player.total} caption={kind === 'none' ? `${screen.name} · a straight cut` : `${ARRIVES.find((a) => a.value === kind)?.label} · ${FEELS[v.feel].label}`} /> },
        { id: 'notes', label: 'Notes', badge: notes.open, panel: notes.panel },
      ]}
      mode={mode}
      onMode={(m) => { setMode(m); if (m === 'motion') { setMap(false); picks.setBoard(false) } }}
      tools={[
        { id: 'select', label: 'Select', icon: <MousePointer2 className="rk-i" />, hotkey: 'v' },
        { id: 'comment', label: 'Comment', icon: <MessageCircle className="rk-i" />, hotkey: 'c', client: true },
      ]}
      tool={tool}
      onTool={setTool}
      presence={<Presence agentBusy={notes.agentBusy} />}
      shareMenu={[
        { label: 'Copy link', icon: <Link className="rk-i" />, onSelect: () => copyLink(params.shareURL(), 'Link to this screen and these values') },
        { label: 'Copy client link', icon: <Eye className="rk-i" />, onSelect: () => copyLink(clientLink(params), 'Client link') },
      ]}
      viewMenu={[
        { label: showMap ? 'Back to one screen' : 'Show the whole flow', kbd: 'F', onSelect: toggleMap },
        { label: showBoard ? 'Back to one version' : 'Compare versions', kbd: 'B', onSelect: toggleBoard },
      ]}
      present={client}
      onPresent={(on) => { setClient(on); setTool('select'); setSel(null); picks.setBoard(false); player.restart() }}
      locked={forced}
      clientNav={client ? { label: player.place, onNext: player.next, onPrev: player.back } : undefined}
      clientAction={notes.clientAction}
      commands={[
        ...SCREENS.map((s) => ({ label: `Go to ${s.name}`, run: () => { setScreen(s.id); setSel(null); setMap(false); picks.setBoard(false) } })),
        { label: 'Show the whole flow', run: () => { picks.setBoard(false); setMap(true); if (mode === 'motion') setMode('tweak') } },
        { label: 'Compare versions', run: () => picks.setBoard(true) },
        { label: 'Star what you see', run: picks.star },
        { label: 'Copy picks for the agent', run: picks.copy },
        { label: 'Comment', run: () => setTool('comment') },
        { label: 'Copy link', run: () => copyLink(params.shareURL(), 'Link') },
        { label: 'Undo', run: () => params.undo() },
      ]}
      onEscape={() => { if (selected) { setSel(null); return true } if (showBoard) { picks.setBoard(false); return true } if (showMap) { setMap(false); return true } }}
      overlay={notes.overlay}
      onCanvasClick={(e, at) => {
        if (notes.click(e, at)) return
        const t = e.target as HTMLElement
        if (showMap) { const s = t.closest<HTMLElement>('[data-s]')?.dataset.s; if (s) { setScreen(s); setSel(null); if (e.detail > 1) setMap(false) } return }
        if (client) return player.tap(e)
        if (tool === 'select') { setSel(t.closest<HTMLElement>('[data-layer]')?.dataset.layer ?? null); if (mode === 'notes') setMode('tweak') }
      }}
    >
      {showBoard
        ? <PickBoard picks={picks} render={(x) => look(x as V, null, <Device screen={screen} />)} />
        : look(v, client ? null : selected, (
          <FlowStage ref={stage} flow={flow} places={places} current={screen.id} ghost={player.ghost} map={showMap}>
            {(s) => <Device screen={SCREENS.find((x) => x.id === s.id)!} />}
          </FlowStage>
        ))}
    </Shell>
  )
}
