/* The tool around the screens. Keep its shape; change the schema, the names and what the panels show.
   Everything tunable is one line in the schema, which gives it a row, undo, a place in the share link and in every note. */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Eye, Link, MessageCircle, MousePointer2, RotateCcw, Square, Workflow } from 'lucide-react'
import {
  Controls, Crumb, FlowStage, IconButton, MotionDock, NavItem, NavSection, PanelHead, PickActions, PickBoard, PickList, Presence, Shell,
  clientLink, copyText, createClock, createParams, defineFlow, defineSchema, folder, layoutFlow, p, shellToast,
  useClientMode, useFlowPlayer, useHistoryHotkeys, useHotkeys, useItemParams, useNotes, usePicks, useValues, type Arrive, type Tunings,
} from '@/components/studio/shell'
import { PIECES, SCREENS, Tuned, screenOf, type Overrides } from './flow'
import { Screen } from './screens'

const NAME = 'Plant care' // the prototype's name: top-left in the tool, and in the client's share sheet

const schema = defineSchema({
  // Tweak tab, nothing selected: the few values that set the look of every screen
  look: folder('Look', {
    accent: p.select('#1f8a5b', ['#1f8a5b', '#2d6bff', '#e2511c', '#17201b'].map((c) => ({ value: c, swatch: c })), { hint: 'Buttons, the mark and the chosen option.' }),
    radius: p.number(16, { min: 0, max: 28, step: 1, unit: 'px', label: 'Corner radius', hint: 'Buttons, cards and the mark.' }),
    gap: p.number(18, { min: 10, max: 28, step: 1, unit: 'px', label: 'Spacing', hint: 'Between blocks and at the screen edge.' }),
    dark: p.boolean(false, { label: 'Dark app', hint: 'The app’s own theme, not the tool’s.' }),
  }),
  // Motion tab: how a screen arrives when a link is followed
  motion: folder('Screens arrive', {
    arrive: p.select('rise', ['rise', 'push', 'fade', 'none'], { display: 'segmented', hint: 'Rise: pieces arrive one after another. Push: the screens slide. Fade: a cross-fade. None: a cut.' }),
    dur: p.number(360, { min: 100, max: 1200, step: 10, unit: 'ms', label: 'Duration', hint: 'How long each piece, or the whole screen, takes.' }),
    stagger: p.number(60, { min: 0, max: 200, step: 5, unit: 'ms', hint: 'Rise only: the delay between one piece and the next.', when: (v) => v.arrive === 'rise' }),
  }),
  // state that belongs in the link and in notes but is never drawn as rows
  doc: folder('Document', {
    screen: p.select(SCREENS[0].id, SCREENS.map((s) => s.id)),
    over: p.data<Overrides>({}),
    tuned: p.data<Tunings>({}), // what was changed on each direction in OPTIONS: the kit reads and writes it
  }),
})
const params = createParams(schema, { id: 'plant-care', version: 1 }) // id: the storage key and the name notes carry
const clock = createClock({ duration: 1000, mode: 'loop', playing: false })
const setScreen = (id: string) => params.replace({ screen: id }, { history: false }) // moving about isn't an undo step

/* Versions (the left column, bottom): S stars the state on the canvas, B puts every version side by side.
   VERSION holds the keys someone would choose between: the look and each piece's own changes, not the current screen
   or the motion. A pick also remembers its screen and, starred in Motion, the playhead: a click on it goes back there. When asked for directions to compare, list them in OPTIONS; each is the defaults with these over them,
   and keeps what the person changes on it when they open another:
     { name: 'Calm', values: { accent: '#2d6bff', radius: 8 } } */
type V = ReturnType<typeof params.values>
const VERSION: (keyof V)[] = ['accent', 'radius', 'gap', 'dark', 'over']
const OPTIONS: { name: string; values: Partial<V> }[] = []
/** the artifact's wrapper, for the canvas's own values or for one version's */
const look = (v: V, children: ReactNode) => (
  <Tuned.Provider value={v.over}>
    <div className="app" data-dark={v.dark || undefined} style={{ '--accent': v.accent, '--radius': `${v.radius}px`, '--gap': `${v.gap}px` } as CSSProperties}>{children}</div>
  </Tuned.Provider>
)

/** the rows one selected piece gets: its defaults are that piece's own */
const pieceSchema = (id: string) => PIECES[id].label !== undefined
  ? defineSchema({ button: folder('Button', {
      label: p.text(PIECES[id].label ?? '', { hint: 'The words on the button.' }),
      go: p.select(PIECES[id].go ?? 'none', [...SCREENS.filter((s) => s !== screenOf(id)).map((s) => ({ value: s.id, label: s.name })), { value: 'none', label: 'Nowhere' }], { label: 'Goes to', display: 'dropdown', hint: 'Where it leads. The flow map follows.' }),
    }) })
  : defineSchema({ piece: folder('Piece', { hidden: p.boolean(false, { label: 'Hidden', hint: 'Take it off the screen without deleting it.' }) }) })

export default function Tool() {
  const v = useValues(params)
  const { client, forced, setClient } = useClientMode()
  const [mode, setMode] = useState('tweak')
  const [tool, setTool] = useState('select')
  const [sel, setSel] = useState<string | null>(null)
  const [mapOn, setMap] = useState(false)
  const stage = useRef<HTMLDivElement>(null)
  useHistoryHotkeys(params)

  const screen = SCREENS.find((s) => s.id === v.screen) ?? SCREENS[0]
  const selected = sel && screenOf(sel) === screen ? sel : null
  const picks = usePicks(params, {
    keys: VERSION, options: OPTIONS, where: ['screen'], playhead: mode === 'motion' && !client ? clock : null,
    onOpen: (pick) => { setSel(null); setMap(false); if (pick.t !== undefined) { picks.setBoard(false); setMode('motion') } },
  })
  const showBoard = picks.board && !client
  const showMap = mapOn && mode !== 'motion' && !client && !showBoard
  const toggleMap = () => { if (client) return; picks.setBoard(false); setMap(!showMap); if (mode === 'motion') setMode('tweak') }
  useEffect(() => { if (picks.board) { setMap(false); setSel(null); setMode((m) => (m === 'motion' ? 'tweak' : m)) } }, [picks.board])
  useHotkeys({ f: { run: toggleMap, label: 'Flow map', group: 'View' } }, [client, showMap, mode])

  const item = useItemParams(params, 'over', selected, pieceSchema, (id) => PIECES[id].name)

  // the flow: read from the screens' own declaration, with anything the tool re-pointed
  const flow = useMemo(() => defineFlow({
    start: SCREENS[0].id,
    screens: SCREENS.map(({ id, name }) => ({ id, name })),
    links: SCREENS.flatMap((s) => s.pieces.filter((x) => x.go).map((x) => ({ from: s.id, on: x.id, to: v.over[x.id]?.go ?? x.go!, label: v.over[x.id]?.label ?? x.label }))).filter((l) => l.to !== 'none'),
  }), [v.over])
  const places = useMemo(() => layoutFlow(flow), [flow])
  const player = useFlowPlayer({
    flow, places, stage, screen: screen.id, onScreen: setScreen, clock, preview: mode === 'motion' && !client,
    arrive: () => ({ kind: v.arrive as Arrive, dur: v.dur, stagger: v.stagger, dist: 16, ease: 'cubic-bezier(.4,0,.2,1)' }),
    pieces: (id) => (SCREENS.find((s) => s.id === id)?.pieces ?? []).map((x) => ({ id: x.id, label: x.name })),
  })
  const notes = useNotes(params, {
    picks, clock, client, tool, onTool: setTool, showPins: mode === 'notes', title: NAME,
    labelFor: (target) => `${screenOf(target)?.name ?? ''} · ${PIECES[target]?.name ?? target}`,
    onGo: (target) => { const s = target && screenOf(target); if (s) setScreen(s.id); setMap(false); setMode('notes') },
  })
  const copy = async (url: string, what: string) => shellToast((await copyText(url)) ? `${what} copied` : 'Couldn’t copy. Is the page focused?')

  return (
    <Shell
      name={NAME}
      fileMenu={[{ label: 'Reset all values', icon: <RotateCcw className="rk-i" />, onSelect: () => { const at = v.screen; params.reset(); setScreen(at) } }]}
      nav={<>
        <NavSection title="Screens" actions={<IconButton small label="Flow map  F" pressed={showMap} onClick={toggleMap}><Workflow className="rk-i" /></IconButton>}>
          {SCREENS.map((s, i) => <NavItem key={s.id} index={i + 1} current={s.id === screen.id} onClick={() => { setScreen(s.id); setSel(null) }} onDoubleClick={() => setMap(false)}>{s.name}</NavItem>)}
        </NavSection>
        <NavSection title="Pieces" grow>
          {screen.pieces.map((x) => <NavItem key={x.id} icon={<Square className="rk-i" />} selected={x.id === selected} onClick={() => { setSel(x.id); setMap(false); picks.setBoard(false); if (mode === 'notes') setMode('tweak') }}>{x.name}</NavItem>)}
        </NavSection>
        <NavSection title="Versions" actions={<PickActions picks={picks} />}><PickList picks={picks} /></NavSection>
      </>}
      modes={[
        { id: 'tweak', label: 'Tweak', panel: selected && item
          ? <><PanelHead><Crumb onClick={() => setSel(null)}>{screen.name}</Crumb><Crumb>/</Crumb><span>{PIECES[selected].name}</span></PanelHead><Controls params={item} /></>
          : <><PanelHead><span>{screen.name}</span><Crumb>screen</Crumb></PanelHead><Controls params={params} folders={['look']} /></> },
        { id: 'motion', label: 'Motion',
          panel: <><PanelHead><span>{screen.name}</span><Crumb>arrives</Crumb></PanelHead><Controls params={params} folders={['motion']} also={() => { requestAnimationFrame(() => clock.replay()) }} /></>,
          dock: <MotionDock clock={clock} lanes={player.lanes} total={player.total} caption={screen.name} /> },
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
      selected={selected}
      presence={<Presence agentBusy={notes.agentBusy} />}
      shareMenu={[
        { label: 'Copy link', icon: <Link className="rk-i" />, onSelect: () => copy(params.shareURL(), 'Link') },
        { label: 'Copy client link', icon: <Eye className="rk-i" />, onSelect: () => copy(clientLink(params), 'Client link') },
      ]}
      viewMenu={[
        { label: showMap ? 'Back to one screen' : 'Show the whole flow', kbd: 'F', onSelect: toggleMap },
        { label: showBoard ? 'Back to one version' : 'Compare versions', kbd: 'B', onSelect: () => picks.setBoard(!showBoard) },
      ]}
      present={client}
      onPresent={(on) => { setClient(on); setTool('select'); setSel(null); picks.setBoard(false); player.restart() }}
      locked={forced}
      clientNav={client ? { label: player.place, onNext: player.next, onPrev: player.back } : undefined}
      clientAction={notes.clientAction}
      commands={[
        ...SCREENS.map((s) => ({ label: `Go to ${s.name}`, run: () => { setScreen(s.id); setSel(null); setMap(false); picks.setBoard(false) } })),
        { label: 'Star what you see', run: picks.star },
        { label: 'Copy picks for the agent', run: picks.copy },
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
        ? <PickBoard picks={picks} render={(x) => look(x as V, <Screen id={screen.id} />)} />
        : look(v, (
          <FlowStage ref={stage} flow={flow} places={places} current={screen.id} ghost={player.ghost} map={showMap}>
            {(s) => <Screen id={s.id} />}
          </FlowStage>
        ))}
    </Shell>
  )
}
