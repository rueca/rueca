/* Rows: the row is the control. One 28px geometry for every kind, label inside on the left, value on the right.
   What sits on the right says what the row is: a fill is a slider, an inset track holds choices, up-and-down
   chevrons open a menu, an edged well takes typing, a switch is a switch.
   A row tells its owner about every change as it happens (onChange) and once when the gesture ends (onCommit),
   so a drag is one undo step. */
import { useRef, useState, type ComponentType, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, ChevronsUpDown } from 'lucide-react'

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
const decimals = (step: number) => (String(step).split('.')[1] ?? '').length
const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

/** A set of choices is one Tab stop: arrows, Home and End move the choice and the focus with it. Put it on each
    choice's onKeyDown, and give only the chosen one tabIndex 0. */
export function roveKey(e: KeyboardEvent<HTMLElement>, i: number, n: number, go: (j: number) => void) {
  if (e.metaKey || e.ctrlKey || e.altKey) return
  const to = ({ ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: n - 1 } as Record<string, number>)[e.key]
  if (to === undefined) return
  e.preventDefault()
  const j = (to + n) % n
  if (j !== i) go(j)
  e.currentTarget.parentElement?.querySelectorAll<HTMLElement>('[role=radio],[role=tab]')[j]?.focus()
}
/** Room for the longest word, so every choice in a track is the same width. */
const CHAR = 6.4
export const segWidth = (labels: string[]) => Math.max(44, Math.ceil(Math.max(...labels.map((l) => l.length)) * CHAR + 16))

interface RowBase { label: string; hint?: string; changed?: boolean; disabled?: boolean }

export interface SliderRowProps extends RowBase {
  value: number
  /** with both bounds the row is a slider; without, it scrubs by `step` per pixel */
  min?: number
  max?: number
  step?: number
  unit?: string
  fmt?: (v: number) => string
  onChange: (v: number) => void
  onCommit?: () => void
  onReset?: () => void
}

export function SliderRow({ label, hint, changed, value, min, max, step = 1, unit, fmt, onChange, onCommit, onReset }: SliderRowProps) {
  const ref = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; v: number; moved: boolean; onVal: boolean } | null>(null)
  const [snap, setSnap] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [editing, setEditing] = useState(false)
  const bounded = min !== undefined && max !== undefined
  const lo = min ?? -Infinity, hi = max ?? Infinity
  const quant = (v: number) => +clamp(Math.round(v / step) * step, lo, hi).toFixed(6)
  const set = (v: number, animate: boolean) => { setSnap(animate); const q = quant(v); if (q !== value) onChange(q) }
  const text = fmt ? fmt(value) : value.toFixed(decimals(step))

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).tagName === 'INPUT') return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { x: e.clientX, v: value, moved: false, onVal: !!(e.target as HTMLElement).closest('.rk-val') }
  }
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d) return
    if (!d.moved && Math.abs(e.clientX - d.x) < 3) return
    if (!d.moved) { d.moved = true; setDragging(true) }
    const dx = e.clientX - d.x, fine = e.shiftKey ? 0.1 : 1
    set(d.v + (bounded ? (dx / e.currentTarget.offsetWidth) * (hi - lo) : dx * step) * fine, false)
  }
  const up = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d) return
    drag.current = null
    setDragging(false)
    if (d.moved) return onCommit?.()
    if (d.onVal || !bounded) return setEditing(true)
    const b = e.currentTarget.getBoundingClientRect()
    set(lo + ((e.clientX - b.left) / b.width) * (hi - lo), true)
    onCommit?.()
  }
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).tagName === 'INPUT') return
    const big = e.shiftKey ? 10 : 1
    const to: Record<string, number> = { ArrowRight: value + step * big, ArrowUp: value + step * big, ArrowLeft: value - step * big, ArrowDown: value - step * big }
    if (bounded) { to.Home = lo; to.End = hi }
    if (e.key in to) { e.preventDefault(); set(to[e.key], true); onCommit?.() }
    if (e.key === 'Enter') { e.preventDefault(); setEditing(true) }
  }
  const finish = (raw: string | null) => {
    setEditing(false)
    const x = raw === null ? NaN : parseFloat(raw)
    if (!Number.isNaN(x)) { set(x, true); onCommit?.() }
    ref.current?.focus()
  }

  return (
    <div ref={ref} className={cx('rk-row rk-slider', snap && 'rk-snap', dragging && 'rk-drag')} role="slider" tabIndex={0} title={hint}
      aria-label={label} aria-valuenow={value} aria-valuemin={min} aria-valuemax={max} aria-valuetext={`${text}${unit ?? ''}`} data-changed={changed || undefined}
      style={{ '--rk-pct': bounded ? `${((value - lo) / (hi - lo)) * 100}%` : '0%' } as CSSProperties}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { drag.current = null; setDragging(false) }}
      onDoubleClick={(e) => { if ((e.target as HTMLElement).tagName !== 'INPUT') onReset?.() }} onKeyDown={key}>
      {bounded && <i className="rk-fill" />}
      <span className="rk-lab">{label}</span>
      <span className="rk-val rk-mono">
        {editing
          ? <input className="rk-mono" autoFocus defaultValue={text} onFocus={(e) => e.currentTarget.select()} onBlur={(e) => finish(e.currentTarget.value)}
              onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.currentTarget.value = text; e.currentTarget.blur() } }} />
          : <>{text}{unit && <i>{unit}</i>}</>}
      </span>
    </div>
  )
}

export interface Choice<T extends string = string> { value: T; label: string; hint?: string; swatch?: string; icon?: ComponentType<{ size?: number; strokeWidth?: number }> }

interface ChoiceRowProps<T extends string> extends RowBase { value: T; options: Choice<T>[]; onChange: (v: T) => void }
/** A few choices, all of them visible in an inset track, the chosen one raised. Up to three sit beside the name;
    four or more take the whole row with the name above (`wide`). `bare`: the section's title already says what
    this is, so there is no name at all. */
export function SegRow<T extends string>({ label, hint, changed, value, options, onChange, bare, wide = options.length > 3 }: ChoiceRowProps<T> & { bare?: boolean; wide?: boolean }) {
  const i = Math.max(0, options.findIndex((o) => o.value === value))
  // a click slides the highlight; a key press jumps (keyboard moves shouldn't animate)
  const [jump, setJump] = useState(false)
  const full = bare || wide
  const track = (
    <div className="rk-segc" role="radiogroup" aria-label={label} data-jump={jump || undefined} onPointerDown={() => setJump(false)}
      style={{ '--rk-n': options.length, '--rk-i': i, '--rk-w': full ? undefined : `${segWidth(options.map((o) => o.label))}px` } as CSSProperties}>
      <i className="rk-hl" />
      {options.map((o, k) => (
        <button key={o.value} role="radio" aria-checked={k === i} tabIndex={k === i ? 0 : -1} title={o.hint}
          onClick={() => { if (k !== i) onChange(o.value) }} onKeyDown={(e) => roveKey(e, k, options.length, (j) => { setJump(true); onChange(options[j].value) })}>{o.label}</button>
      ))}
    </div>
  )
  if (!full) return <div className="rk-row rk-seg" title={hint} data-changed={changed || undefined}><span className="rk-lab">{label}</span>{track}</div>
  return (
    <div className="rk-stack" title={hint} data-changed={changed || undefined}>
      {!bare && <span className="rk-lab">{label}</span>}
      {track}
    </div>
  )
}

/** tabIndex for choice k: the chosen one is the Tab stop (the first, if the value isn't among them) */
const chosen = (options: Choice[], value: string, k: number) => (k === Math.max(0, options.findIndex((o) => o.value === value)) ? 0 : -1)

/** Choices that are colours. */
export function SwatchRow<T extends string>({ label, hint, changed, value, options, onChange }: ChoiceRowProps<T>) {
  return (
    <div className="rk-row" title={hint} data-changed={changed || undefined}>
      <span className="rk-lab">{label}</span>
      <div className="rk-sw" role="radiogroup" aria-label={label}>
        {options.map((o, k) => <button key={o.value} role="radio" aria-checked={o.value === value} tabIndex={chosen(options, value, k)} aria-label={o.label} title={o.label} style={{ '--rk-c': o.swatch ?? o.value } as CSSProperties}
          onClick={() => onChange(o.value)} onKeyDown={(e) => roveKey(e, k, options.length, (j) => onChange(options[j].value))} />)}
      </div>
    </div>
  )
}

/** Many choices: a row that opens the platform's own menu, so it works with a keyboard and on a phone. The menu
    covers the whole row (anywhere on it opens it); the row draws the name, the current choice and the chevrons. */
export function SelectRow<T extends string>({ label, hint, changed, value, options, onChange }: ChoiceRowProps<T>) {
  return (
    <div className="rk-row rk-pick" title={hint} data-changed={changed || undefined}>
      <span className="rk-lab">{label}</span>
      <span className="rk-pick-v">{options.find((o) => o.value === value)?.label ?? value}</span>
      <ChevronsUpDown className="rk-i" aria-hidden />
      <select aria-label={label} value={value} onChange={(e) => onChange(e.currentTarget.value as T)}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </div>
  )
}

/** Choices worth a picture and a line each (motion feels, layouts): a grid of tiles. */
export function TilesRow<T extends string>({ label, value, options, onChange }: ChoiceRowProps<T>) {
  return (
    <div className="rk-presets" role="radiogroup" aria-label={label}>
      {options.map((o, k) => (
        <button key={o.value} className="rk-pre" role="radio" aria-checked={o.value === value} tabIndex={chosen(options, value, k)}
          onClick={() => onChange(o.value)} onKeyDown={(e) => roveKey(e, k, options.length, (j) => onChange(options[j].value))}>
          {o.icon && <o.icon size={26} strokeWidth={1.75} />}
          <span><b>{o.label}</b>{o.hint}</span>
        </button>
      ))}
    </div>
  )
}

export function ToggleRow({ label, hint, changed, value, onChange }: RowBase & { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button className="rk-row rk-toggle" role="switch" aria-checked={value} aria-label={label} title={hint} data-changed={changed || undefined} onClick={() => onChange(!value)}>
      <span className="rk-lab">{label}</span><i className="rk-tog" />
    </button>
  )
}

export function TextRow({ label, hint, changed, value, placeholder, onChange, onCommit }: RowBase & { value: string; placeholder?: string; onChange: (v: string) => void; onCommit?: () => void }) {
  return (
    <label className="rk-row rk-text" title={hint} data-changed={changed || undefined}>
      <span className="rk-lab">{label}</span>
      <input aria-label={label} value={value} placeholder={placeholder} spellCheck={false} onChange={(e) => onChange(e.currentTarget.value)} onBlur={onCommit}
        onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur() }} />
    </label>
  )
}

export function ColorRow({ label, hint, changed, value, onChange, onCommit }: RowBase & { value: string; onChange: (v: string) => void; onCommit?: () => void }) {
  return (
    <label className="rk-row" title={hint} data-changed={changed || undefined}>
      <span className="rk-lab">{label}</span>
      <span className="rk-hex rk-mono">{value.replace('#', '').toUpperCase()}</span>
      <span className="rk-colorwell" style={{ '--rk-c': value } as CSSProperties}><input type="color" value={value} onChange={(e) => onChange(e.currentTarget.value)} onBlur={onCommit} /></span>
    </label>
  )
}

/** A named group of rows. The chevron beside the title folds it; a worded Reset shows only once something inside
    is off its default (leave `onReset` out where the defaults mean nothing to the person). */
export function Section({ title, changed, onReset, defaultOpen = true, sticky = true, children }: { title: string; changed?: boolean; onReset?: () => void; defaultOpen?: boolean; sticky?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen)
  const head = useRef<HTMLButtonElement>(null)
  return (
    <div className="rk-sec" data-closed={!open || undefined} data-changed={changed || undefined}>
      <div className="rk-sec-h" style={sticky ? undefined : { position: 'static' }}>
        <button ref={head} className="rk-sec-t" aria-expanded={open} onClick={() => setOpen(!open)}><ChevronRight className="rk-i rk-chev" aria-hidden /><span>{title}</span></button>
        {onReset && changed && <button className="rk-reset" title={`Put ${title.toLowerCase()} back to its defaults`} onClick={() => { onReset(); head.current?.focus() }}>Reset</button>}
      </div>
      <div className="rk-sec-b">{children}</div>
    </div>
  )
}

export function PanelHead({ children }: { children: ReactNode }) { return <div className="rk-ph">{children}</div> }
/** A quiet word beside the panel's title. With `onClick` it is the way back: a button with a chevron. */
export const Crumb = ({ children, onClick }: { children: ReactNode; onClick?: () => void }) =>
  onClick ? <button className="rk-crumb rk-back" onClick={onClick}><ChevronLeft className="rk-i" aria-hidden />{children}</button> : <span className="rk-crumb">{children}</span>
