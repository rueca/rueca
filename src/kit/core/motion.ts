/* ---------------------------------------------------------------------------
   How something moves, as one value: how long, and along what line. Three ways to say it, told apart by their fields:

     { duration: 360, curve: [0.4, 0, 0.2, 1] }        a curve (cubic-bezier)
     { duration: 480, bounce: 0.35 }                   a spring, by feel (what Apple, Figma and Motion call it)
     { stiffness: 180, damping: 14, mass: 1 }          the same spring, by its physics

     p.motion({ duration: 480, bounce: 0.35 })         in a schema: the row is a graph
     el.animate(frames, { duration: t.dur, easing: t.ease })      with t = timing(v.move)
     `transition: transform ${t.dur}ms ${t.ease}`                 or in CSS
     motionAt(v.move, ms)                              0 → 1, for anything drawn by hand

   A spring's `duration` is how long it seems to take. It keeps settling for a while after that, so timing() gives
   the whole length as `dur` and where the settling begins as `settles`.
--------------------------------------------------------------------------- */
import { cssLinear, cubicBezier, stepResponse, type Bezier } from './ease'

export interface CurveMotion { duration: number; curve: Bezier }
export interface SpringMotion { duration: number; bounce: number }
export interface PhysicsMotion { stiffness: number; damping: number; mass: number }
export type Motion = CurveMotion | SpringMotion | PhysicsMotion
export type MotionKind = 'curve' | 'spring' | 'physics'

/** The starting points a motion row offers. */
export const MOTIONS: Record<string, Motion> = {
  Snappy: { duration: 220, curve: [0.2, 0, 0, 1] },
  Smooth: { duration: 360, curve: [0.4, 0, 0.2, 1] },
  Gentle: { duration: 700, bounce: 0 },
  Bouncy: { duration: 480, bounce: 0.45 },
}

/** The most bounce a spring by feel takes. Past this it reads as broken; by its physics it can still go there. */
export const MAX_BOUNCE = 0.8
/** nothing plays longer than this: a spring with almost no damping would ring for minutes */
const LONGEST = 10_000
/** a spring is at rest once it stays this close to the end (under half a pixel across a phone) */
const REST = 0.001

export const motionKind = (m: Motion): MotionKind => ('curve' in m ? 'curve' : 'bounce' in m ? 'spring' : 'physics')

/** natural frequency (rad/s) and damping ratio: what both kinds of spring come down to */
const spring = (m: SpringMotion | PhysicsMotion) => 'bounce' in m
  ? { w: (2 * Math.PI) / (m.duration / 1000), z: 1 - m.bounce }
  : { w: Math.sqrt(m.stiffness / m.mass), z: m.damping / (2 * Math.sqrt(m.stiffness * m.mass)) }

/** ms until a spring is at rest. Read from the envelope while it rings, so the length changes smoothly as you drag. */
function restAt(w: number, z: number): number {
  const steady = (ratio: number) => { // no ringing: it only ever gets closer, so halve the interval until found
    const at = stepResponse(w, ratio)
    let lo = 0, hi = LONGEST
    for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (1 - at(mid) > REST) lo = mid; else hi = mid }
    return hi
  }
  if (z >= 1) return steady(z)
  const ringing = (1000 * Math.log(1 / (REST * Math.sqrt(1 - z * z)))) / (z * w)
  return Math.min(LONGEST, z > 0.9 ? Math.min(ringing, steady(1)) : ringing)
}

/** How long it seems to take, in ms. */
export const motionDuration = (m: Motion): number => ('duration' in m ? m.duration : 2000 * Math.PI / spring(m).w)

/** How long it takes until nothing moves any more, in ms. */
export function motionLength(m: Motion): number {
  if ('curve' in m) return m.duration
  const { w, z } = spring(m)
  return Math.ceil(restAt(w, z))
}

/** Where it is `ms` after it starts: 0 at the start, 1 at the end, past 1 when it overshoots. */
export function motionAt(m: Motion, ms: number): number {
  if (ms <= 0) return 0
  if (ms >= motionLength(m)) return 1
  if ('curve' in m) return cubicBezier(m.curve)(ms / m.duration)
  const { w, z } = spring(m)
  return stepResponse(w, z)(ms)
}

/** false only in browsers from before 2024: they get a plain ease of the same length instead of an error */
const drawsSprings = () => typeof CSS === 'undefined' || !CSS.supports || CSS.supports('transition-timing-function', 'linear(0, 1)')

export interface Timing {
  /** ms, the whole of it */
  dur: number
  /** a CSS easing */
  ease: string
  /** springs only: the ms at which it seems done and is only settling */
  settles?: number
}

/** The numbers an animation needs. Spread it into a flow's `arrive`, or use it with animate() and CSS transitions. */
export function timing(m: Motion): Timing {
  const dur = motionLength(m)
  if ('curve' in m) return { dur, ease: `cubic-bezier(${m.curve.join(', ')})` }
  const { w, z } = spring(m), at = stepResponse(w, z)
  const settles = Math.min(dur, Math.round(motionDuration(m)))
  if (!drawsSprings()) return { dur, ease: 'cubic-bezier(0.2, 0.9, 0.3, 1)', settles }
  // a point for about every frame, and exactly at rest on the last one
  return { dur, ease: cssLinear((p) => (p >= 1 ? 1 : at(p * dur)), Math.min(300, Math.max(24, Math.ceil(dur / 12)))), settles }
}

const round = (v: number, to: number) => Math.round(v / to) * to
const tidy = (v: number) => +v.toFixed(3)

/** The same motion said another way. Spring ↔ physics is the same spring; to and from a curve only the length carries
    over, so pass the `last` value of that kind to go back to it. */
export function motionAs(m: Motion, kind: MotionKind, last?: Motion): Motion {
  if (motionKind(m) === kind) return m
  const duration = Math.max(10, round(motionDuration(m), 10))
  if (kind === 'curve') return { duration, curve: last && 'curve' in last ? last.curve : [0.4, 0, 0.2, 1] }
  if (kind === 'spring') return { duration, bounce: 'curve' in m ? (last && 'bounce' in last ? last.bounce : 0.2) : tidy(Math.min(MAX_BOUNCE, Math.max(0, round(1 - spring(m).z, 0.01)))) }
  if ('curve' in m) return last && 'mass' in last ? last : motionAs(motionAs(m, 'spring'), 'physics')
  const { w, z } = spring(m as SpringMotion)
  return { stiffness: tidy(round(w * w, 0.1)), damping: tidy(round(2 * z * w, 0.1)), mass: 1 }
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

/** A motion from storage, a link or a hand-written option, held to values that can play; null if it isn't one. */
export function asMotion(v: unknown): Motion | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null
  const o = v as Record<string, unknown>
  const num = (k: string) => (typeof o[k] === 'number' && Number.isFinite(o[k]) ? (o[k] as number) : null)
  const duration = num('duration'), bounce = num('bounce'), stiffness = num('stiffness'), damping = num('damping')
  if (duration !== null && Array.isArray(o.curve)) {
    const c = o.curve
    if (c.length !== 4 || !c.every((n) => typeof n === 'number' && Number.isFinite(n))) return null
    return { duration: clamp(duration, 1, LONGEST), curve: [clamp(c[0], 0, 1), c[1], clamp(c[2], 0, 1), c[3]] } // x outside 0–1 isn't a curve CSS can play
  }
  if (duration !== null && bounce !== null) return { duration: clamp(duration, 10, LONGEST), bounce: clamp(bounce, 0, MAX_BOUNCE) }
  if (stiffness !== null && damping !== null) return { stiffness: clamp(stiffness, 1, 20_000), damping: clamp(damping, 0.5, 1000), mass: clamp(num('mass') ?? 1, 0.1, 100) }
  return null
}

/** Four numbers from what someone typed or pasted: `cubic-bezier(.4, 0, .2, 1)`, `.4,0,.2,1` or `0.4 0 0.2 1`. */
export function parseCurve(s: string): Bezier | null {
  const inner = s.match(/cubic-bezier\(([^)]*)\)/i)?.[1] ?? s
  const n = inner.trim().replace(/^[[(]|[\])];?$/g, '').split(/[\s,]+/).filter(Boolean).map(Number)
  if (n.length !== 4 || n.some((x) => !Number.isFinite(x))) return null
  return [clamp(n[0], 0, 1), n[1], clamp(n[2], 0, 1), n[3]]
}
