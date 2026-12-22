/* Shell: one docked shell with named, capped regions.

     ┌ left: where ──┬──────── canvas ────────┬ right: what ───┐
     │ name ▾        │                        │ presence ▶ Share│
     │ nav sections  │        children        │ ≤ 3 tabs = mode │
     │               │        [ dock ≤ 7 ]    │ the mode's panel│
     └───────────────┴─ the mode's dock ──────┴────────────────┘

   What goes where is the component's shape, not a guideline: there is no slot for a top bar, a mode can't
   add a region, tools live only in the dock, and Share is the one filled button. Everything else an app wants
   to offer goes in the file menu, the share menu, the zoom menu or the palette (⌘K). */
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Menu } from '@base-ui/react/menu'
import { Check, ChevronDown, ChevronLeft, ChevronRight, Laptop, PanelLeft, PanelLeftClose, Play, Smartphone, Tablet } from 'lucide-react'
import '@fontsource-variable/inter'
import '@fontsource-variable/geist-mono'
import './shell.css'
import { pauseHotkeys, useHotkeys } from '../core/hotkeys'
import { useTheme } from '../core/theme'
import { roveKey } from './rows'
import { PAGE_SIZES, revealPiece } from './page-size'
import type { PageView } from './page'
import { SizeContext } from './tool'

export interface ShellMode { id: string; label: string; badge?: number; panel: ReactNode; /** docks under the canvas while this mode is on (a timeline) */ dock?: ReactNode }
export interface ShellTool { id: string; label: string; icon: ReactNode; hotkey?: string; /** also offered to a client in the present view */ client?: boolean }
export type ShellMenuItem = { label: string; icon?: ReactNode; kbd?: string; /** the one that is on: a check takes the icon's place */ current?: boolean; onSelect?: () => void } | 'separator'
export interface ShellCommand { label: string; run: () => void }
type UpTo3<T> = [T] | [T, T] | [T, T, T]

export interface ShellProps {
  /** identity, top-left. The file menu sits behind it */
  name: string
  fileMenu?: ShellMenuItem[]
  /** left column: where you are (screens, layers). Use <NavSection> and <NavItem> */
  nav: ReactNode
  /** the right column's tabs are the only mode switch: at most three */
  modes: UpTo3<ShellMode>
  mode: string
  onMode: (id: string) => void
  /** the only floating surface: at most seven tools */
  tools: ShellTool[]
  tool: string
  onTool: (id: string) => void
  /** people and agents here now, beside Present and Share */
  presence?: ReactNode
  shareMenu: ShellMenuItem[]
  /** view options live behind the zoom percentage, never at rest */
  viewMenu?: ShellMenuItem[]
  /** a web page is on the canvas (usePage): its sizes head the zoom menu, and a client can look at it as on a phone */
  page?: PageView
  /** both columns closed: what a client sees */
  present: boolean
  onPresent: (on: boolean) => void
  /** stepping through a flow in the present view: where you are, and the way back and forward (also ← →) */
  clientNav?: { label: string; onPrev?: () => void; onNext?: () => void }
  /** the client's one action (send their comments): the only filled button in the present view */
  clientAction?: { label: string; onSelect: () => void }
  /** a client's link: there is no way out of the present view, and only its own keys work (Esc, ← →, its tools') */
  locked?: boolean
  /** everything reachable from ⌘K */
  commands?: ShellCommand[]
  /** the data-layer id of the selected piece: the shell outlines it, so the artifact needn't know about selection */
  selected?: string | null
  /** drawn over the canvas in window coordinates (pins) */
  overlay?: ReactNode
  /** a click on the canvas or anything in it (not the dock, pins or menus). `at` is in canvas coordinates */
  onCanvasClick?: (e: React.MouseEvent<HTMLDivElement>, at: { x: number; y: number }) => void
  /** Esc, after the shell's own steps (close a menu, drop the tool): clear the selection */
  onEscape?: () => boolean | void
  children: ReactNode
}

const ShellCtx = createContext<{ root: HTMLElement | null }>({ root: null })
/** The shell's root element: portals render into it so they inherit its tokens. */
export const useShellRoot = () => useContext(ShellCtx).root

/* a toast any part of the tool can raise */
let pushToast: (msg: string) => void = () => {}
export const shellToast = (msg: string) => pushToast(msg)

/** Fired on window after the canvas re-fits, so overlays that measure the DOM (pins) can follow. */
export const LAYOUT_EVENT = 'rueca:layout'
/** Ask the canvas to fit its content again (a page's edge was let go). */
export const REFIT_EVENT = 'rueca:refit'
const PHONE = PAGE_SIZES.find((s) => s.id === 'phone')!
const SIZE_ICON: Record<string, typeof Laptop> = { laptop: Laptop, tablet: Tablet, phone: Smartphone }

export function Shell(p: ShellProps) {
  const { theme, toggle: toggleTheme } = useTheme()
  const [root, setRoot] = useState<HTMLDivElement | null>(null)
  const [leftOpen, setLeftOpen] = useState(true)
  const [palette, setPalette] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [zoom, setZoom] = useState(1)
  const canvas = useRef<HTMLDivElement>(null)
  const fit = useRef<HTMLDivElement>(null)

  if (import.meta.env?.DEV && p.tools.length > 7) console.warn(`[rueca] the dock holds seven tools at most; ${p.tools.length} were given. Move the rest to the palette.`)
  const mode = p.modes.find((m) => m.id === p.mode) ?? p.modes[0]
  const tools = p.present ? p.tools.filter((t) => t.client) : p.tools

  useEffect(() => {
    let timer = 0
    pushToast = (msg) => { setToast(msg); clearTimeout(timer); timer = window.setTimeout(() => setToast(null), 2200) }
    return () => { clearTimeout(timer); pushToast = () => {} }
  }, [])

  /* small windows collapse in a fixed order: the left column goes first (it comes back from the canvas corner) */
  useEffect(() => {
    const m = matchMedia('(max-width: 960px)')
    const on = () => setLeftOpen(!m.matches)
    on()
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])

  /* a client's own phone: the page is the screen, at its real size */
  const fill = p.present && !!p.page?.fill
  /* a piece chosen in the left column may be further down the page */
  useEffect(() => { if (!p.present) revealPiece(canvas.current, p.selected) }, [p.selected, p.present])

  /* scale the canvas content to fit, and say so */
  useLayoutEffect(() => {
    const c = canvas.current, f = fit.current
    if (!c || !f) return
    const run = () => {
      const w = f.offsetWidth, h = f.offsetHeight
      if (!w || !h || f.querySelector('[data-resizing]')) return
      if (fill) { setZoom(1); window.dispatchEvent(new Event(LAYOUT_EVENT)); return }
      const z = Math.min(1, Math.max(0.1, Math.min((c.clientWidth - 72) / w, (c.clientHeight - 132) / h)))
      setZoom(z) // the scale is applied from state below, so the picture can never disagree with the number
      window.dispatchEvent(new Event(LAYOUT_EVENT))
    }
    const ro = new ResizeObserver(run)
    ro.observe(c); ro.observe(f)
    window.addEventListener(REFIT_EVENT, run)
    run()
    return () => { ro.disconnect(); window.removeEventListener(REFIT_EVENT, run) }
  }, [fill])
  useEffect(() => { window.dispatchEvent(new Event(LAYOUT_EVENT)) })

  /* a client's link: the tool's own keys (undo, star, ⌘K…) are off, whoever bound them */
  const closed = p.present && !!p.locked
  useEffect(() => (closed ? pauseHotkeys() : undefined), [closed])
  const hotkeys: Record<string, { run: () => void; label: string; group: string }> = {
    ...(closed ? {} : {
      'mod+k': { run: () => setPalette((o) => !o), label: 'Search actions', group: 'View' },
      'mod+\\': { run: () => p.onPresent(!p.present), label: 'Present', group: 'View' },
    }),
    esc: { run: () => { if (palette) return setPalette(false); if (p.tool !== p.tools[0].id) return p.onTool(p.tools[0].id); if (p.onEscape?.()) return; if (p.present && !closed) p.onPresent(false) }, label: 'Back out one step', group: 'View' },
  }
  if (p.present && p.clientNav?.onNext) hotkeys.arrowright = { run: p.clientNav.onNext, label: 'Next screen', group: 'Present' }
  if (p.present && p.clientNav?.onPrev) hotkeys.arrowleft = { run: p.clientNav.onPrev, label: 'Previous screen', group: 'Present' }
  for (const t of tools) if (t.hotkey) hotkeys[t.hotkey] = { run: () => p.onTool(t.id), label: t.label, group: 'Tools' }
  useHotkeys(hotkeys, [palette, p.tool, p.present, p.locked, tools.map((t) => t.id).join(), !!p.clientNav?.onNext, !!p.clientNav?.onPrev], { modal: closed })

  const commands = useMemo<ShellCommand[]>(() => [
    ...p.modes.map((m) => ({ label: m.label, run: () => p.onMode(m.id) })),
    ...(p.commands ?? []),
    ...(p.page ? PAGE_SIZES.map((s) => ({ label: `${s.label} size`, run: () => p.page!.show(s.width) })) : []),
    { label: p.present ? 'Exit present' : 'Present', run: () => p.onPresent(!p.present) },
    { label: theme === 'dark' ? 'Light interface' : 'Dark interface', run: toggleTheme },
  ], [p, theme, toggleTheme])

  const { size, usualSize, applied } = p.page ?? {}
  const sizing = useMemo(() => (size && usualSize && applied ? { size, usual: usualSize, applied } : null), [size, usualSize]) // eslint-disable-line react-hooks/exhaustive-deps
  const onPhone = p.page?.width === PHONE.width
  const sizes: ShellMenuItem[] = p.page ? [...PAGE_SIZES.map((s, i) => { const I = SIZE_ICON[s.id]; return { label: s.label, icon: <I className="rk-i" />, kbd: String(i + 1), current: s.width === p.page!.width, onSelect: () => p.page!.show(s.width) } }), ...(p.viewMenu?.length ? ['separator' as const] : [])] : []

  const ident = (
    <ShellMenu items={p.fileMenu ?? []} align="start">
      <button className="rk-name"><i className="rk-mark" />{p.name}<ChevronDown className="rk-i" /></button>
    </ShellMenu>
  )

  return (
    <ShellCtx.Provider value={{ root }}>
      <div ref={setRoot} className="rk" data-theme={theme} data-tool={p.tool} data-left={leftOpen ? undefined : 'closed'} data-present={p.present || undefined} data-fill={fill || undefined}>
        <div className="rk-left">
          <div className="rk-ident">{ident}<span className="rk-sp" />
            <button className="rk-ib" title="Hide sidebar" aria-label="Hide sidebar" onClick={() => setLeftOpen(false)}><PanelLeftClose className="rk-i" /></button>
          </div>
          {p.nav}
        </div>

        <div className="rk-canvas" ref={canvas} onClick={(e) => {
          if ((e.target as HTMLElement).closest('.rk-dock,.rk-zoom,.rk-client,.rk-pins,.rk-pop,.rk-fallback,.rk-toast,.rk-board,.rk-page-edge')) return
          const b = e.currentTarget.getBoundingClientRect()
          p.onCanvasClick?.(e, { x: e.clientX - b.left, y: e.clientY - b.top })
        }}>
          {p.selected && !p.present && <style>{`.rk-canvas [data-layer="${CSS.escape(p.selected)}"]{outline:2px solid var(--rk-sel)${p.tool === 'select' ? '!important' : ''}}`}</style>}
          <div className="rk-flow" ref={fit} style={{ '--rk-z': zoom } as CSSProperties}>{p.children}</div>
          {p.overlay}
          <div className="rk-fallback"><button className="rk-ib" title="Show sidebar" aria-label="Show sidebar" onClick={() => setLeftOpen(true)}><PanelLeft className="rk-i" /></button></div>

          <div className="rk-dock" role="toolbar" aria-label="Tools">
            {p.tools.map((t) => <button key={t.id} className="rk-ib" aria-pressed={t.id === p.tool} title={t.hotkey ? `${t.label}  ${t.hotkey.toUpperCase()}` : t.label} aria-label={t.label} onClick={() => p.onTool(t.id)}>{t.icon}</button>)}
            <i className="rk-dv" />
            <button className="rk-kb rk-mono" title="Everything else" onClick={() => setPalette(true)}>⌘K</button>
          </div>
          <ShellMenu align="end" side="top" items={[...sizes, ...(p.viewMenu ?? []), ...(p.viewMenu?.length || p.page ? ['separator' as const] : []), { label: theme === 'dark' ? 'Light interface' : 'Dark interface', onSelect: toggleTheme }]}>
            <button className="rk-zoom rk-mono" aria-label="Zoom and view options">{p.page && <span>{p.page.label}</span>}{Math.round(zoom * 100)}%<ChevronDown className="rk-i" /></button>
          </ShellMenu>

          <div className="rk-client">
            <div className="rk-cname"><i className="rk-mark" />{p.name}</div>
            {!closed && <button className="rk-exit" onClick={() => p.onPresent(false)}>Exit preview <kbd className="rk-kbd">Esc</kbd></button>}
            {(tools.length > 0 || p.clientAction || p.clientNav || p.page) && <div className="rk-cbar">
              {p.clientNav && <div className="rk-step"><button aria-label="Previous screen" disabled={!p.clientNav.onPrev} onClick={p.clientNav.onPrev}><ChevronLeft className="rk-i" /></button><span>{p.clientNav.label}</span><button aria-label="Next screen" disabled={!p.clientNav.onNext} onClick={p.clientNav.onNext}><ChevronRight className="rk-i" /></button><i className="rk-dv" /></div>}
              {p.page && !fill && <button aria-pressed={onPhone} onClick={() => p.page!.show((onPhone ? PAGE_SIZES[0] : PHONE).width)}><Smartphone className="rk-i" />Phone</button>}
              {tools.map((t) => <button key={t.id} aria-pressed={t.id === p.tool} onClick={() => p.onTool(t.id === p.tool ? p.tools[0].id : t.id)}>{t.icon}{t.label}</button>)}
              {p.clientAction && <button className="rk-primary" onClick={p.clientAction.onSelect}>{p.clientAction.label}</button>}</div>}
          </div>

          {palette && !closed && <Palette commands={commands} onClose={() => setPalette(false)} />}
          {toast && <div className="rk-toast" role="status">{toast}</div>}
        </div>

        <div className="rk-right">
          <div className="rk-rhead">
            <div className="rk-pres">{p.presence}</div>
            <span className="rk-sp" />
            <button className="rk-ib" title="Present  ⌘\" aria-label="Present" onClick={() => p.onPresent(true)}><Play className="rk-i" /></button>
            <ShellMenu items={p.shareMenu} align="end"><button className="rk-share">Share</button></ShellMenu>
          </div>
          <div className="rk-tabs">
            <div className="rk-segc" role="tablist" style={{ '--rk-n': p.modes.length, '--rk-i': p.modes.indexOf(mode) } as CSSProperties}>
              <i className="rk-hl" />
              {p.modes.map((m, k) => <button key={m.id} role="tab" aria-selected={m.id === mode.id} tabIndex={m.id === mode.id ? 0 : -1} onClick={() => p.onMode(m.id)}
                onKeyDown={(e) => roveKey(e, k, p.modes.length, (j) => p.onMode(p.modes[j].id))}>{m.label}{!!m.badge && <i className="rk-badge">{m.badge}</i>}</button>)}
            </div>
          </div>
          <div className="rk-panel" role="tabpanel" aria-label={mode.label}><SizeContext.Provider value={sizing}>{mode.panel}</SizeContext.Provider></div>
        </div>

        <div className="rk-bottom">{!p.present && mode.dock}</div>
      </div>
    </ShellCtx.Provider>
  )
}

/** A menu one level deep. Items only: a menu never opens another panel. */
export function ShellMenu({ items, children, align = 'start', side = 'bottom' }: { items: ShellMenuItem[]; children: React.ReactElement; align?: 'start' | 'end'; side?: 'top' | 'bottom' }) {
  const root = useShellRoot()
  return (
    <Menu.Root>
      <Menu.Trigger render={children} />
      <Menu.Portal container={root}>
        <Menu.Positioner side={side} align={align} sideOffset={6} style={{ zIndex: 20 }}>
          <Menu.Popup className="rk-pop">
            {items.map((it, i) => it === 'separator'
              ? <Menu.Separator key={i} className="rk-pop-sep" />
              : <Menu.Item key={i} className="rk-pop-item" onClick={it.onSelect} aria-current={it.current || undefined}>{it.current ? <Check className="rk-i" /> : it.icon}<span>{it.label}</span>{it.kbd && <kbd className="rk-kbd">{it.kbd}</kbd>}</Menu.Item>)}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}

function Palette({ commands, onClose }: { commands: ShellCommand[]; onClose: () => void }) {
  const [q, setQ] = useState('')
  const [idx, setIdx] = useState(0)
  const hits = commands.filter((c) => c.label.toLowerCase().includes(q.toLowerCase()))
  const at = Math.min(idx, Math.max(0, hits.length - 1))
  const run = (c?: ShellCommand) => { onClose(); c?.run() }
  return (
    <>
      <div style={{ position: 'absolute', inset: 0, zIndex: 19 }} onPointerDown={onClose} />
      <div className="rk-pop rk-pal" role="dialog" aria-label="Search actions">
        <input autoFocus placeholder="Search actions and screens" value={q} onChange={(e) => { setQ(e.currentTarget.value); setIdx(0) }}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.key === 'ArrowDown') { e.preventDefault(); setIdx(Math.min(at + 1, hits.length - 1)) }
            if (e.key === 'ArrowUp') { e.preventDefault(); setIdx(Math.max(at - 1, 0)) }
            if (e.key === 'Enter') run(hits[at])
            if (e.key === 'Escape') onClose()
          }} />
        <div role="listbox">
          {hits.map((c, i) => <button key={c.label} role="option" aria-selected={i === at} className={`rk-pop-item${i === at ? ' rk-on' : ''}`} onClick={() => run(c)}><span>{c.label}</span></button>)}
        </div>
      </div>
    </>
  )
}

/** A titled group in the left column, with at most two small actions on its header. */
export function NavSection({ title, actions, grow, children }: { title: string; actions?: ReactNode; grow?: boolean; children: ReactNode }) {
  return (
    <div className={grow ? 'rk-navsec rk-grow' : 'rk-navsec'}>
      <div className="rk-sech"><span>{title}</span>{actions}</div>
      <div className="rk-list">{children}</div>
    </div>
  )
}

export function NavItem({ children, index, icon, current, selected, count, onClick, onDoubleClick }: { children: ReactNode; index?: number; icon?: ReactNode; current?: boolean; selected?: boolean; count?: number; onClick?: () => void; onDoubleClick?: () => void }) {
  return (
    <button className={selected ? 'rk-li rk-sel' : 'rk-li'} aria-current={current || undefined} onClick={onClick} onDoubleClick={onDoubleClick}>
      {index !== undefined && <span className="rk-n rk-mono">{index}</span>}{icon}{children}{!!count && <span className="rk-dot">{count}</span>}
    </button>
  )
}

export function IconButton({ label, pressed, small, onClick, children }: { label: string; pressed?: boolean; small?: boolean; onClick?: () => void; children: ReactNode }) {
  return <button className={small ? 'rk-ib rk-sm' : 'rk-ib'} title={label} aria-label={label} aria-pressed={pressed} onClick={onClick}>{children}</button>
}
