import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createClock } from '@kit/core/clock'
import { MOTIONS, asMotion, motionAs, motionAt, motionLength, parseCurve, timing, type Motion } from '@kit/core/motion'
import { createParams } from '@kit/core/params'
import { defineSchema, folder, p } from '@kit/core/schema'
import { Controls } from '@kit/shell/Controls'
import { transitionLanes, transitionLength } from '@kit/shell/flow'
import { NUDGE_RUN_MS } from '@kit/shell/rows'

;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true

/** the same spring, integrated in tiny steps: what the closed form has to agree with */
const simulate = (k: number, c: number, m: number, ms: number) => { let x = 0, v = 0; const dt = 2e-5; for (let i = 0; i < ms / 1000 / dt; i++) { v += ((-k * (x - 1) - c * v) / m) * dt; x += v * dt } return x }

describe('motion', () => {
  it('moves like the real spring, ringing, critical and sluggish', () => {
    for (const [stiffness, damping, mass] of [[180, 14, 1], [400, 40, 1], [100, 60, 1], [400, 8, 2]]) for (const ms of [40, 120, 300])
      expect(motionAt({ stiffness, damping, mass }, ms)).toBeCloseTo(simulate(stiffness, damping, mass, ms), 2)
  })

  it('is at rest at the end of its length, and starts at 0', () => {
    for (const m of [...Object.values(MOTIONS), { duration: 480, bounce: 0.8 }, { stiffness: 100, damping: 100, mass: 1 }] as Motion[]) {
      const len = motionLength(m)
      expect(motionAt(m, 0)).toBe(0)
      expect(motionAt(m, len)).toBe(1)
      expect(Math.abs(1 - motionAt(m, len - 1))).toBeLessThan(0.02)
    }
  })

  it('a spring by feel takes about its duration, then settles; more bounce goes further past the end', () => {
    expect(motionAt({ duration: 400, bounce: 0 }, 400)).toBeGreaterThan(0.98)
    expect(motionLength({ duration: 400, bounce: 0 })).toBeGreaterThan(400)
    const peak = (bounce: number) => Math.max(...Array.from({ length: 200 }, (_, i) => motionAt({ duration: 400, bounce }, i * 5)))
    expect(peak(0)).toBeLessThanOrEqual(1)
    expect(peak(0.3)).toBeGreaterThan(1.02)
    expect(peak(0.6)).toBeGreaterThan(peak(0.3))
  })

  it('changes length smoothly as the bounce is dragged', () => {
    let last = motionLength({ duration: 480, bounce: 0 })
    for (let b = 1; b <= 80; b++) { const len = motionLength({ duration: 480, bounce: b / 100 }); expect(Math.abs(len - last) / last).toBeLessThan(0.08); last = len }
  })

  it('gives an animation its numbers: a curve as it is, a spring as linear() that ends on 1', () => {
    expect(timing({ duration: 360, curve: [0.4, 0, 0.2, 1] })).toEqual({ dur: 360, ease: 'cubic-bezier(0.4, 0, 0.2, 1)' })
    const t = timing({ duration: 480, bounce: 0.45 })
    expect(t.settles).toBe(480)
    expect(t.dur).toBeGreaterThan(480)
    const points = t.ease.match(/^linear\((.+)\)$/)![1].split(', ').map(Number)
    expect(points[0]).toBe(0)
    expect(points.at(-1)).toBe(1)
    expect(Math.max(...points)).toBeGreaterThan(1.1)
  })

  it('falls back to a plain ease of the same length where linear() is unknown', () => {
    const real = globalThis.CSS
    vi.stubGlobal('CSS', { supports: () => false })
    try { expect(timing({ duration: 480, bounce: 0.45 }).ease).toMatch(/^cubic-bezier/) } finally { vi.stubGlobal('CSS', real) }
  })

  it('says the same spring by feel and by physics, and there and back', () => {
    const feel: Motion = { duration: 480, bounce: 0.35 }, physics = motionAs(feel, 'physics')
    expect(motionAs(physics, 'spring')).toEqual(feel)
    for (const ms of [60, 180, 400]) expect(motionAt(physics, ms)).toBeCloseTo(motionAt(feel, ms), 2)
  })

  it('keeps the length when it turns into a curve, and the last curve comes back', () => {
    expect(motionAs({ duration: 480, bounce: 0.35 }, 'curve', { duration: 200, curve: [0.1, 0.2, 0.3, 0.4] })).toEqual({ duration: 480, curve: [0.1, 0.2, 0.3, 0.4] })
  })

  it('takes only what can play from a link or an option', () => {
    expect(asMotion({ duration: 300, curve: [2, 1.5, -1, 0] })).toEqual({ duration: 300, curve: [1, 1.5, 0, 0] })
    expect(asMotion({ duration: 300, bounce: 4 })).toEqual({ duration: 300, bounce: 0.8 })
    expect(asMotion({ stiffness: 200, damping: 0 })).toEqual({ stiffness: 200, damping: 0.5, mass: 1 })
    for (const bad of ['smooth', null, 3, [], {}, { duration: 300 }, { duration: 300, curve: [0, 0, 1] }, { duration: NaN, bounce: 0 }]) expect(asMotion(bad)).toBeNull()
  })

  it('reads a pasted curve in the forms people have it', () => {
    for (const s of ['cubic-bezier(.4, 0, .2, 1)', 'transition: all 1s cubic-bezier(.4,0,.2,1);', '.4,0,.2,1', '[0.4, 0, 0.2, 1]', '0.4 0 0.2 1']) expect(parseCurve(s)).toEqual([0.4, 0, 0.2, 1])
    for (const s of ['', 'ease-out', '.4, 0, .2', '1,2,3,4,5']) expect(parseCurve(s)).toBeNull()
  })

  it('tells the timeline where a spring is only settling', () => {
    const t = { kind: 'rise' as const, stagger: 60, dist: 16, ...timing({ duration: 480, bounce: 0.45 }) }
    expect(transitionLanes(t, [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }])).toEqual([{ id: 'a', label: 'A', start: 0, end: t.dur, settles: 480 }, { id: 'b', label: 'B', start: 60, end: 60 + t.dur, settles: 540 }])
    expect(transitionLength(t, 2)).toBe(60 + t.dur)
  })
})

describe('the motion row', () => {
  const schema = defineSchema({ move: folder('Feel', { feel: p.motion({ duration: 360, curve: [0.4, 0, 0.2, 1] }) }) })
  let root: Root | null = null, n = 0
  const mount = () => {
    const params = createParams(schema, { id: `motion${++n}`, url: false }), clock = createClock({ playing: false }), host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    act(() => root!.render(createElement(Controls, { params, clock })))
    const press = (el: Element, key: string, shiftKey = false) => act(() => { el.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true })) })
    const click = (name: string) => act(() => { [...host.querySelectorAll<HTMLElement>('[role=radio]')].find((e) => e.textContent!.includes(name))!.click() })
    return { params, clock, host, press, click, feel: () => params.values().feel, slider: (l: string) => host.querySelector<HTMLElement>(`[role=slider][aria-label="${l}"]`) }
  }
  afterEach(() => { act(() => root?.unmount()); root = null; document.body.innerHTML = ''; vi.useRealTimers() })

  it('moves a handle with the arrow keys, one undo step for the run', () => {
    vi.useFakeTimers()
    const t = mount(), h = t.slider('Handle at the start')!
    t.press(h, 'ArrowRight'); t.press(h, 'ArrowUp', true)
    expect(t.feel()).toEqual({ duration: 360, curve: [0.41, 0.1, 0.2, 1] })
    act(() => { vi.advanceTimersByTime(NUDGE_RUN_MS) })
    expect(t.params.getState().pastLabels).toEqual(['Feel'])
    act(() => { t.params.undo() })
    expect(t.feel()).toEqual({ duration: 360, curve: [0.4, 0, 0.2, 1] })
  })

  it('takes a preset as one step, and marks it until it is tuned', () => {
    const t = mount(), on = () => t.host.querySelector('.rk-pre[aria-checked=true] b')?.textContent
    expect(on()).toBe('Smooth')
    t.click('Bouncy')
    expect(t.feel()).toEqual(MOTIONS.Bouncy)
    expect(on()).toBe('Bouncy')
    expect(t.params.getState().pastLabels).toHaveLength(1)
    t.press(t.slider('Bounce')!, 'ArrowRight')
    expect(t.feel()).toEqual({ duration: 480, bounce: 0.46 })
    expect(on()).toBeUndefined()
  })

  it('keeps what each kind was set to while you look at another', () => {
    const t = mount()
    t.press(t.slider('Handle at the end')!, 'ArrowLeft', true)
    t.click('Spring')
    expect(t.feel()).toEqual({ duration: 360, bounce: 0.2 })
    t.click('Physics')
    expect(t.slider('Stiffness')).toBeTruthy()
    t.click('Curve')
    expect(t.feel()).toEqual({ duration: 360, curve: [0.4, 0, 0.1, 1] })
  })
})
