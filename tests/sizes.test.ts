import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, createElement, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createParams, createItemParams, bindItem } from '@kit/core/params'
import { coerce, defaultsOf, defineSchema, folder, p } from '@kit/core/schema'
import { captureSnapshot, formatNotePrompt } from '@kit/core/notes'
import { atSize, overBuilt } from '@kit/core/sizes'
import { Controls } from '@kit/shell/Controls'
import { SizeContext } from '@kit/shell/tool'
import { pickKeys, fullVersion } from '@kit/shell/pick-list'
import { sizeAt } from '@kit/shell/page-size'

;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true
const schema = defineSchema({
  look: folder('Look', { size: p.number(84, { min: 36, max: 120, sizes: { phone: 55 } }), gap: p.number(20, { min: 0, max: 80, sizes: true }), radius: p.number(12, { min: 0, max: 40 }) }),
  doc: folder('Document', { width: p.page() }),
})
let n = 0
const make = (o = {}) => createParams(schema, { id: `sizes${++n}`, url: false, ...o })

describe('a value for each size', () => {
  it('gives the artifact plain names, the size’s own value where it has one', () => {
    const v = { size: 84, 'size@phone': 55, 'size@tablet': null, over: { h: { w: 1, 'w@phone': 2 } }, list: [1] }
    expect(atSize(v, 'phone')).toEqual({ size: 55, over: { h: { w: 2 } }, list: [1] })
    expect(atSize(v, 'tablet')).toEqual({ size: 84, over: { h: { w: 1 } }, list: [1] })
    const none = { a: 1, over: { h: { w: 1 } } }
    expect(atSize(none, 'phone')).toBe(none)
    expect(v.size).toBe(84)
  })
  it('a piece starts with its own values per size, whatever was changed at another', () => {
    const built = { h: { size: 84, 'size@phone': 55 }, w: { text: 'a' } }
    expect(atSize(overBuilt(built, { h: { size: 108 } }), 'phone')).toEqual({ h: { size: 55 }, w: { text: 'a' } })
    expect(atSize(overBuilt(built, undefined), 'laptop').h).toEqual({ size: 84 })
  })
  it('goes by the page’s breakpoints', () => {
    expect([390, 640, 641, 1000, 1001].map((w) => sizeAt(w))).toEqual(['phone', 'phone', 'tablet', 'tablet', 'laptop'])
    expect(sizeAt(950, { phone: 640, tablet: 900 })).toBe('laptop')
  })
  it('is held to the same limits, and null means it follows', () => {
    const s = make()
    expect(s.values()).toMatchObject({ size: 84, 'size@phone': 55, 'size@tablet': null, 'gap@phone': null })
    s.patch({ 'size@phone': 500 }); expect(s.values()['size@phone']).toBe(120)
    s.patch({ 'size@phone': null }); expect(s.values()['size@phone']).toBeNull()
    expect(coerce(schema.look.params.size, null).ok).toBe(false)
  })
})

describe('kept like any other value', () => {
  it('undo, reset and saved looks', () => {
    const s = make()
    s.patch({ 'gap@phone': 8 }); expect(s.getState().pastLabels).toEqual(['Gap on the phone'])
    s.undo(); expect(s.values()['gap@phone']).toBeNull(); s.redo(); expect(s.values()['gap@phone']).toBe(8)
    s.savePreset('Mine', { keys: ['gap'] }); s.reset(); expect(s.values()['gap@phone']).toBeNull()
    s.applyPreset('Mine'); expect(s.values()['gap@phone']).toBe(8)
  })
  it('a version named by its control holds every size of it', () => {
    const s = make()
    expect(pickKeys(s, { keys: ['size'] })).toEqual(['size', 'size@laptop', 'size@tablet', 'size@phone'])
    expect(pickKeys(s, { except: ['size', 'gap'] })).toEqual(['radius'])
    expect(fullVersion(s, pickKeys(s, { keys: ['size'] }), { size: 108, 'size@phone': 71 })).toMatchObject({ size: 108, 'size@phone': 71, 'size@tablet': null })
  })
  it('a note names it, and says nothing of sizes that follow', () => {
    const s = make(); s.patch({ 'size@phone': 62 })
    const snapshot = captureSnapshot({ params: s })
    expect(Object.keys(snapshot.changed)).toEqual(['size@phone'])
    expect(snapshot.values).toEqual({ size: 84, 'size@phone': 62, gap: 20, radius: 12, width: 1280 })
    expect(formatNotePrompt({ kind: 'comment', text: 'x', snapshot })).toContain('Size on the phone')
  })
  it('one piece’s rows write only what differs', () => {
    const piece = defineSchema({ t: folder('Type', { size: p.number(84, { sizes: { phone: 55 } }) }) }), item = createItemParams(piece, 'h')
    let kept: unknown
    const off = bindItem(item, { read: () => ({}), write: () => { kept = item.toJSON({ changedOnly: true }) }, commit: () => {}, subscribe: () => () => {} })
    item.patch({ 'size@phone': 60 }); expect(kept).toEqual({ 'size@phone': 60 }); off()
    expect(defaultsOf(piece)).toMatchObject({ size: 84, 'size@phone': 55 })
  })
})

describe('the rows', () => {
  let roots: Root[] = []
  afterEach(() => { act(() => roots.forEach((r) => r.unmount())); roots = []; document.body.innerHTML = ''; vi.restoreAllMocks() })
  const draw = (el: ReactElement) => { const box = document.body.appendChild(document.createElement('div')), r = createRoot(box); roots.push(r); act(() => r.render(el)); return { box, again: (e: ReactElement) => act(() => r.render(e)) } }
  const at = (params: ReturnType<typeof make>, size: 'laptop' | 'phone', applied = true) => createElement(SizeContext.Provider, { value: { size, usual: 'laptop', applied: () => applied } }, createElement(Controls, { params }))
  const names = (box: HTMLElement) => [...box.querySelectorAll('[role=slider]')].map((e) => `${e.getAttribute('aria-label')} ${e.getAttribute('aria-valuenow')}`)
  const press = (box: HTMLElement, name: string, key: string) => act(() => { box.querySelector(`[aria-label="${name}"]`)!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })) })

  it('show and change the size on screen; the rest change every size', () => {
    const s = make(), { box, again } = draw(at(s, 'laptop'))
    expect(names(box)).toEqual(['Size 84', 'Gap 20', 'Radius 12'])
    again(at(s, 'phone')); expect(names(box)).toEqual(['Size, phone only 55', 'Gap, phone only 20', 'Radius 12'])
    press(box, 'Size, phone only', 'ArrowRight'); press(box, 'Radius', 'ArrowRight')
    expect(s.values()).toMatchObject({ size: 84, 'size@phone': 56, radius: 13 })
  })
  it('one that follows starts from the main value, and keeps its own from then on', () => {
    const s = make(), { box } = draw(at(s, 'phone'))
    act(() => s.patch({ gap: 40 })); expect(names(box)[1]).toBe('Gap, phone only 40')
    press(box, 'Gap, phone only', 'ArrowLeft'); act(() => s.patch({ gap: 60 }))
    expect(names(box)[1]).toBe('Gap, phone only 39')
  })
  it('say so when they can’t work', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    draw(createElement(Controls, { params: make() })); expect(warn.mock.calls.flat().join()).toContain('need a web page')
    draw(at(make(), 'phone', false)); expect(warn.mock.calls.flat().join()).toContain('page.at(v)')
  })
})
