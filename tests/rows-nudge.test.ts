import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createParams } from '@kit/core/params'
import { defineSchema, folder, p } from '@kit/core/schema'
import { Controls } from '@kit/shell/Controls'
import { NUDGE_RUN_MS } from '@kit/shell/rows'

;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true
const schema = defineSchema({ look: folder('Look', { radius: p.number(14, { min: 0, max: 28, step: 1, label: 'Corner radius' }) }) })
let n = 0
const make = () => createParams(schema, { id: `nudge${++n}`, url: false })

let root: Root | null = null
const mount = (params: ReturnType<typeof make>) => {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root!.render(createElement(Controls, { params, folders: ['look'] })))
  return host.querySelector<HTMLElement>('[role=slider]')!
}
afterEach(() => { act(() => root?.unmount()); root = null; document.body.innerHTML = ''; vi.useRealTimers() })
const press = (el: Element, key: string) => act(() => { el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })) })

describe('arrow-key nudges on a slider row', () => {
  it('are one undo step for a run on one row (14 → 19, one undo → 14)', () => {
    vi.useFakeTimers()
    const params = make()
    const row = mount(params)
    for (let i = 0; i < 5; i++) press(row, 'ArrowRight')
    expect(params.values().radius).toBe(19)
    act(() => { vi.advanceTimersByTime(NUDGE_RUN_MS) })
    expect(params.getState().pastLabels).toEqual(['Corner radius'])
    act(() => { params.undo() })
    expect(params.values().radius).toBe(14)
    expect(params.canUndo()).toBe(false)
  })

  it('end when the row loses focus, and an undo mid-run takes the whole run back', () => {
    vi.useFakeTimers()
    const params = make()
    const row = mount(params)
    press(row, 'ArrowRight'); press(row, 'ArrowRight')
    act(() => { row.dispatchEvent(new FocusEvent('focusout', { bubbles: true })) })
    expect(params.getState().pastLabels).toHaveLength(1)
    press(row, 'ArrowLeft'); press(row, 'ArrowLeft'); press(row, 'ArrowLeft')
    act(() => { params.undo() })          // before the run has ended
    expect(params.values().radius).toBe(16)
    act(() => { vi.advanceTimersByTime(NUDGE_RUN_MS) })
    expect(params.values().radius).toBe(16)   // the run's late end doesn't write over the undo
    expect(params.canRedo()).toBe(true)
  })
})
