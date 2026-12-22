/* MotionRow: how something moves, tuned by looking at it. Drawn for a `p.motion()` line in a schema.
     presets   starting points, each drawn as it moves
     graph     position over time, from where it starts to where it ends. A curve has two handles to drag; with a
               `clock`, a dot rides the line as the motion plays
     Curve · Spring · Physics   three ways to say the same thing; what you had in each is kept while you try another
   Like every row it reports each change (final = false) and the end of the gesture (final = true): one undo step. */
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import type { Clock } from '../core/clock'
import type { Bezier } from '../core/ease'
import { MAX_BOUNCE, MOTIONS, motionAs, motionAt, motionDuration, motionKind, motionLength, parseCurve, type Motion, type MotionKind } from '../core/motion'
import { SegRow, SliderRow, TilesRow, useNudges, type Choice } from './rows'

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const KINDS: Choice<MotionKind>[] = [
  { value: 'curve', label: 'Curve', hint: 'Starts and stops along a line you draw.' },
  { value: 'spring', label: 'Spring', hint: 'Lands like something real. Set how long it takes and how much it bounces.' },
  { value: 'physics', label: 'Physics', hint: 'The same spring in the numbers code uses.' },
]

/** the line itself, in a box where x runs 0…w over the motion and y runs from h (start) up to 0 (end) */
function linePath(m: Motion, w: number, h: number, x0 = 0, y0 = 0) {
  if ('curve' in m) { const [a, b, c, d] = m.curve; return `M${x0} ${y0 + h}C${x0 + a * w} ${y0 + h - b * h} ${x0 + c * w} ${y0 + h - d * h} ${x0 + w} ${y0}` }
  const len = motionLength(m), n = Math.min(240, Math.max(48, Math.round(len / 10)))
  return 'M' + Array.from({ length: n + 1 }, (_, i) => `${(x0 + (i / n) * w).toFixed(2)} ${(y0 + h - motionAt(m, (i / n) * len) * h).toFixed(2)}`).join('L')
}
const tileIcon = (m: Motion) => { const d = linePath(m, 24, 18, 3, 12); return function MotionIcon({ size = 26, strokeWidth = 1.75 }: { size?: number; strokeWidth?: number }) {
  return <svg width={size} height={size} viewBox="0 0 30 34" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>
} }

/* the graph's own units: it is drawn 244 wide and scales with the panel */
const W = 244, H = 148, PAD = 14, FLOOR = -0.3, CEIL = 1.6

export function MotionGraph({ value, onChange, clock }: { value: Motion; /** left out: a picture, nothing to drag */ onChange?: (m: Motion, final: boolean) => void; clock?: Clock }) {
  const svg = useRef<SVGSVGElement>(null), dot = useRef<SVGCircleElement>(null)
  const drag = useRef<{ i: 0 | 1; x: number; y: number; from: [number, number]; moved: boolean } | null>(null)
  const now = useRef(value)
  now.current = value
  const len = motionLength(value)
  // a wild spring by its physics can pass the top of the graph: make room for it
  const top = useMemo(() => { if ('curve' in value) return CEIL; let hi = 1; for (let i = 0; i <= 120; i++) hi = Math.max(hi, motionAt(value, (i / 120) * Math.min(len, 2 * motionDuration(value)))); return Math.max(CEIL, hi + 0.06) }, [value, len])
  const px = (t: number) => PAD + t * (W - PAD * 2), unit = H / (top - FLOOR), py = (v: number) => (top - v) * unit
  const curve = 'curve' in value ? value.curve : null

  useEffect(() => {
    if (!clock) return
    return clock.onTick((t) => { const at = Math.min(t, len); dot.current?.setAttribute('cx', String(px(at / len))); dot.current?.setAttribute('cy', String(py(motionAt(value, at)))) })
  }, [clock, value, len, top]) // eslint-disable-line react-hooks/exhaustive-deps

  const put = (i: 0 | 1, x: number, y: number) => {
    const m = now.current
    if (!('curve' in m)) return
    const next = [...m.curve] as Bezier
    next[i * 2] = +Math.min(1, Math.max(0, x)).toFixed(2)
    next[i * 2 + 1] = +Math.min(CEIL, Math.max(FLOOR, y)).toFixed(2)
    if (!same(next, m.curve)) onChange?.({ ...m, curve: next }, false)
  }
  const { nudge, end } = useNudges(() => onChange?.(now.current, true))
  const down = (i: 0 | 1) => (e: PointerEvent<SVGGElement>) => {
    if (!curve || !onChange) return
    end()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { i, x: e.clientX, y: e.clientY, from: [curve[i * 2], curve[i * 2 + 1]], moved: false }
  }
  const move = (e: PointerEvent<SVGGElement>) => {
    const d = drag.current
    if (!d || !svg.current) return
    d.moved = true
    const k = (W / svg.current.getBoundingClientRect().width) * (e.shiftKey ? 0.1 : 1)
    put(d.i, d.from[0] + ((e.clientX - d.x) * k) / (W - PAD * 2), d.from[1] - ((e.clientY - d.y) * k) / unit)
  }
  const up = () => { const d = drag.current; drag.current = null; if (d?.moved) onChange?.(now.current, true) }
  const key = (i: 0 | 1) => (e: KeyboardEvent) => {
    const step = e.shiftKey ? 0.1 : 0.01
    const by = ({ ArrowRight: [step, 0], ArrowLeft: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] } as Record<string, [number, number]>)[e.key]
    if (!by || !curve) return
    e.preventDefault()
    put(i, curve[i * 2] + by[0], curve[i * 2 + 1] + by[1])
    nudge()
  }

  const handle = (i: 0 | 1) => {
    const [x, y] = [curve![i * 2], curve![i * 2 + 1]]
    const cx = px(x), cy = Math.min(H - 6, Math.max(6, py(y))) // typed values may lie off the graph: the handle waits at its edge
    return (
      <g key={i} className="rk-mg-h" role="slider" tabIndex={0} aria-label={i ? 'Handle at the end' : 'Handle at the start'} aria-valuemin={0} aria-valuemax={1} aria-valuenow={x} aria-valuetext={`${x}, ${y}`}
        onPointerDown={down(i)} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key(i)} onBlur={end}>
        <line x1={px(i)} y1={py(i)} x2={cx} y2={cy} /><circle className="rk-hit" cx={cx} cy={cy} r={14} /><circle className="rk-knob" cx={cx} cy={cy} r={4.5} />
      </g>
    )
  }

  return (
    <svg ref={svg} className="rk-mg" viewBox={`0 0 ${W} ${H}`} role="group" aria-label="Position over time">
      <path className="rk-mg-ax" d={`M${PAD} ${py(1)}H${W - PAD}M${PAD} ${py(0)}H${W - PAD}`} />
      <path className="rk-mg-l" d={linePath(value, W - PAD * 2, unit, PAD, py(1))} />
      {curve && onChange && <>{handle(0)}{handle(1)}</>}
      {clock && <circle ref={dot} className="rk-mg-d" r={4.5} cx={px(0)} cy={py(0)} />}
    </svg>
  )
}

/** The curve as four numbers: type them, or paste a cubic-bezier() from anywhere. */
function CurveText({ value, onChange }: { value: Bezier; onChange: (c: Bezier) => void }) {
  const text = value.join(', ')
  const [draft, setDraft] = useState<string | null>(null)
  const take = (s: string) => { const c = parseCurve(s); if (c && !same(c, value)) onChange(c); return !!c }
  return (
    <label className="rk-row rk-text" title="The curve in numbers. Paste a cubic-bezier() here to use it.">
      <span className="rk-lab">Points</span>
      <input className="rk-mono" aria-label="Curve points" spellCheck={false} value={draft ?? text} onFocus={(e) => { setDraft(text); const el = e.currentTarget; requestAnimationFrame(() => el.select()) }}
        onChange={(e) => setDraft(e.currentTarget.value)}
        onPaste={(e) => { const s = e.clipboardData.getData('text'); const c = parseCurve(s); if (c) { e.preventDefault(); take(s); setDraft(c.join(', ')) } }}
        onBlur={() => { if (draft !== null) take(draft); setDraft(null) }}
        onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') setDraft(text); if (e.key === 'Enter' || e.key === 'Escape') { const el = e.currentTarget; requestAnimationFrame(() => el.blur()) } }} />
    </label>
  )
}

export interface MotionRowProps {
  label: string
  value: Motion
  /** what a double-click on one of its sliders goes back to */
  initial?: Motion
  presets?: Record<string, Motion>
  /** the clock that plays it: a dot rides the graph */
  clock?: Clock
  onChange: (m: Motion, final: boolean) => void
}

export function MotionRow({ label, value, initial, presets = MOTIONS, clock, onChange }: MotionRowProps) {
  const kind = motionKind(value)
  // what each kind was last set to, so looking at another loses nothing
  const last = useRef<Partial<Record<MotionKind, Motion>>>({})
  last.current[kind] = value
  const names = Object.keys(presets)
  const tiles = useMemo(() => Object.entries(presets).map(([name, m]) => ({ value: name, label: name, hint: `${Math.round(motionDuration(m))} ms`, icon: tileIcon(m) })), [JSON.stringify(presets)]) // eslint-disable-line react-hooks/exhaustive-deps

  const num = (name: string, hint: string, v: number, [min, max, step]: [number, number, number], unit: string | undefined, to: (x: number) => Motion, start?: number) => (
    <SliderRow key={name} label={name} hint={hint} value={v} min={min} max={max} step={step} unit={unit} changed={start !== undefined && start !== v}
      onChange={(x) => onChange(to(x), false)} onCommit={() => onChange(latest.current, true)} onReset={start === undefined ? undefined : () => onChange(to(start), true)} />
  )
  const latest = useRef(value)
  latest.current = value
  const was = <K extends string>(k: K) => (initial && motionKind(initial) === kind && k in initial ? (initial as unknown as Record<K, number>)[k] : undefined)

  return (
    <>
      {names.length > 0 && <TilesRow label={label} value={names.find((n) => same(presets[n], value)) ?? ''} options={tiles} onChange={(n) => onChange(presets[n], true)} />}
      <MotionGraph value={value} onChange={onChange} clock={clock} />
      <SegRow bare label={`${label}: set it as`} value={kind} options={KINDS} onChange={(k) => onChange(motionAs(value, k, last.current[k]), true)} />
      {'curve' in value && <>
        {num('Duration', 'How long it takes.', value.duration, [50, 1500, 10], 'ms', (duration) => ({ ...value, duration }), was('duration'))}
        <CurveText value={value.curve} onChange={(curve) => onChange({ ...value, curve }, true)} />
      </>}
      {'bounce' in value && <>
        {num('Duration', 'How long it seems to take. It settles for a little longer.', value.duration, [50, 1500, 10], 'ms', (duration) => ({ ...value, duration }), was('duration'))}
        {num('Bounce', 'How far it goes past the end before it lands. At 0 it doesn’t.', Math.round(value.bounce * 100), [0, MAX_BOUNCE * 100, 1], '%', (b) => ({ ...value, bounce: b / 100 }), was('bounce') === undefined ? undefined : Math.round(was('bounce')! * 100))}
      </>}
      {'mass' in value && <>
        {num('Stiffness', 'How hard it is pulled to the end. More is faster.', value.stiffness, [10, 1000, 1], undefined, (stiffness) => ({ ...value, stiffness }), was('stiffness'))}
        {num('Damping', 'What slows it down. Less means more bounce.', value.damping, [1, 100, 0.5], undefined, (damping) => ({ ...value, damping }), was('damping'))}
        {num('Mass', 'How heavy it is. More is slower and swings wider.', value.mass, [0.1, 5, 0.1], undefined, (mass) => ({ ...value, mass }), was('mass'))}
      </>}
    </>
  )
}
