/* MotionDock: the timeline. It docks under the canvas and only while a motion mode is on.
   Lanes are given, never kept by hand: pass the same numbers that drive the animation. */
import { useEffect, useRef, type CSSProperties, type PointerEvent, type ReactNode } from 'react'
import { Pause, Play, Repeat, SkipBack } from 'lucide-react'
import { useClock, type Clock } from '../core/clock'
import { useHotkeys } from '../core/hotkeys'

export interface Lane { id: string; label: string; start: number; end: number; /** a spring: from here it seems done and is only settling, drawn lighter */ settles?: number }

/** The gap between ruler ticks, in ms: round numbers, and never more than about ten ticks however long the motion
    (200 ms for a half-second transition, 1 s for an 8 s loop). */
export function rulerStep(total: number): number {
  for (const step of [200, 500, 1000, 2000, 5000, 10_000, 30_000, 60_000]) if (total / step <= 10) return step
  return 60_000 * Math.ceil(total / 600_000)
}
const tickLabel = (t: number, step: number) => (step >= 60_000 ? `${t / 60_000}m` : `${t / 1000}s`)

export function MotionDock({ clock, lanes, total, caption }: { clock: Clock; lanes: Lane[]; /** where the motion ends, in ms */ total: number; caption?: ReactNode }) {
  const playing = useClock(clock, (s) => s.playing)
  const loops = useClock(clock, (s) => s.mode !== 'once')
  const head = useRef<HTMLElement>(null)
  const time = useRef<HTMLSpanElement>(null)
  const step = rulerStep(total)
  const span = Math.ceil((total + step * 0.4) / step) * step // a little room after the end, on a whole tick
  const ticks: number[] = []
  for (let t = 0; t <= span; t += step) ticks.push(t)

  useEffect(() => clock.onTick((t) => {
    const at = Math.min(t, total)
    if (head.current) head.current.style.left = `${(at / span) * 100}%`
    if (time.current) time.current.textContent = (at / 1000).toFixed(2)
  }), [clock, span, total])

  useHotkeys({ space: { run: () => clock.toggle(), label: 'Play / pause', group: 'Motion' } }, [clock])

  const scrub = (e: PointerEvent<HTMLDivElement>) => {
    const b = e.currentTarget.getBoundingClientRect()
    clock.pause()
    clock.seek(Math.max(0, Math.min(total, ((e.clientX - b.left) / b.width) * span)))
  }

  return (
    <div className="rk-tl">
      <div className="rk-tp">
        <button className="rk-ib" title="Back to start" aria-label="Back to start" onClick={() => { clock.pause(); clock.seek(0) }}><SkipBack className="rk-i" /></button>
        <button className="rk-ib" title="Play  Space" aria-label={playing ? 'Pause' : 'Play'} onClick={() => clock.toggle()}>{playing ? <Pause className="rk-i" /> : <Play className="rk-i" />}</button>
        <button className="rk-ib" title="Loop" aria-label="Loop" aria-pressed={loops} onClick={() => clock.setState({ mode: loops ? 'once' : 'loop', loop: !loops })}><Repeat className="rk-i" /></button>
        <span className="rk-time rk-mono"><span ref={time} style={{ color: 'var(--rk-fg)' }}>0.00</span><span> / {(total / 1000).toFixed(2)}s</span></span>
        <span className="rk-sp" />
        {caption && <span style={{ color: 'var(--rk-fg-3)' }}>{caption}</span>}
      </div>
      <div className="rk-body">
        <div className="rk-names">{lanes.map((l) => <div key={l.id}>{l.label}</div>)}</div>
        <div className="rk-track" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); scrub(e) }} onPointerMove={(e) => { if (e.buttons) scrub(e) }}>
          <div className="rk-ruler rk-mono">{ticks.map((t) => <span key={t} style={{ left: `${(t / span) * 100}%` }}>{tickLabel(t, step)}</span>)}</div>
          {lanes.map((l) => <div className="rk-lane" key={l.id}><i className="rk-clip" style={{ left: `${(l.start / span) * 100}%`, width: `${((l.end - l.start) / span) * 100}%`, '--rk-done': l.settles === undefined ? undefined : `${((l.settles - l.start) / (l.end - l.start)) * 100}%` } as CSSProperties} /></div>)}
          <i className="rk-head" ref={head} />
        </div>
      </div>
    </div>
  )
}
