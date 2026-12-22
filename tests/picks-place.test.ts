import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createParams } from '@kit/core/params'
import { defineSchema, folder, p } from '@kit/core/schema'
import { usePicks, type Picks } from '@kit/shell/picks'

;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true
const schema = defineSchema({
  look: folder('Look', { radius: p.number(14, { min: 0, max: 28, step: 1, label: 'Corner radius' }) }),
  doc: folder('Document', { screen: p.select('cart', ['cart', 'pay']) }),
})
let n = 0
const make = () => createParams(schema, { id: `place${++n}`, url: false })

let root: Root | null = null
beforeEach(() => { localStorage.clear(); vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('no notes server')))) }) // looking for the notes server
afterEach(() => { act(() => root?.unmount()); root = null; document.body.innerHTML = ''; vi.restoreAllMocks(); vi.unstubAllGlobals() })

/** usePicks as the starter wires it: the screen is where you are, the playhead counts only in Motion */
function harness(params: ReturnType<typeof make>) {
  const clock = { time: vi.fn(() => 240.4), seek: vi.fn(), pause: vi.fn() }
  const out: { picks?: Picks; motion: boolean } = { motion: false }
  const opened: string[] = []
  const H = () => {
    out.picks = usePicks(params, { keys: ['radius'], where: ['screen'], playhead: out.motion ? clock : null, onOpen: (pick) => { opened.push(pick.name); if (pick.t !== undefined) out.motion = true } })
    return null
  }
  root = createRoot(document.createElement('div'))
  const render = () => act(() => root!.render(createElement(H)))
  render()
  return { clock, opened, render, get: () => out.picks!, motion: (m: boolean) => { out.motion = m; render() } }
}

describe('a pick remembers where it was starred', () => {
  it('goes back to its screen from the list, as one undo step with the look', () => {
    const params = make()
    const h = harness(params)
    act(() => { params.patch({ screen: 'pay', radius: 3 }) })
    act(() => h.get().star())
    expect(h.get().list[0]).toMatchObject({ name: 'Pick A', where: { screen: 'pay' } })
    expect(h.get().list[0].t).toBeUndefined()            // starred outside Motion: no playhead
    act(() => { params.patch({ screen: 'cart', radius: 20 }) })
    act(() => h.get().open('Pick A'))
    expect(params.values()).toMatchObject({ screen: 'pay', radius: 3 })
    act(() => { params.undo() })
    expect(params.values()).toMatchObject({ screen: 'cart', radius: 20 })
    expect(h.opened).toEqual(['Pick A'])
  })

  it('returns to its screen even when its look is already on the canvas', () => {
    const params = make()
    const h = harness(params)
    act(() => { params.patch({ screen: 'pay' }) })
    act(() => h.get().star())
    act(() => { params.patch({ screen: 'cart' }) })
    expect(h.get().current?.name).toBe('Pick A')
    act(() => h.get().open('Pick A'))
    expect(params.values().screen).toBe('pay')
  })

  it('leaves you on your screen when opened from the board', () => {
    const params = make()
    const h = harness(params)
    act(() => { params.patch({ screen: 'pay', radius: 3 }) })
    act(() => h.get().star())
    act(() => { params.patch({ screen: 'cart', radius: 20 }) })
    act(() => h.get().open('Pick A', { here: true }))
    expect(params.values()).toMatchObject({ screen: 'cart', radius: 3 })
    expect(h.opened).toEqual([])
  })

  it('keeps the playhead when starred in Motion, and puts it back there', () => {
    const params = make()
    const h = harness(params)
    const frames: FrameRequestCallback[] = []
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((f) => { frames.push(f); return frames.length })
    h.motion(true)
    act(() => h.get().star())
    expect(h.get().list[0].t).toBe(240)
    h.motion(false)
    act(() => { params.patch({ radius: 20 }) })
    act(() => h.get().open('Pick A'))                     // onOpen opens Motion: the clock is given again
    act(() => frames.forEach((f) => f(0)))
    expect(h.clock.pause).toHaveBeenCalled()
    expect(h.clock.seek).toHaveBeenLastCalledWith(240)
  })
})
