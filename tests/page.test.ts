import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createParams } from '@kit/core/params'
import { coerce, defineSchema, folder, p } from '@kit/core/schema'
import { formatNotePrompt } from '@kit/core/notes'
import { dragWidth, pageHeight, pageName } from '@kit/shell/page-size'
import { usePage, type PageView } from '@kit/shell/page'
import { useNoteQueue, type NoteQueue } from '@kit/shell/notes'
import { packComments, unpackComments } from '@kit/shell/link-notes'
import { pickKeys } from '@kit/shell/pick-list'

;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true
const schema = defineSchema({ look: folder('Look', { radius: p.number(14, { min: 0, max: 28 }) }), doc: folder('Document', { width: p.page() }) })
let n = 0
const make = () => createParams(schema, { id: `page${++n}`, url: false })

describe('the size a page is shown at', () => {
  it('has a name, or its width', () => {
    expect([1280, 820, 390, 612].map((w) => pageName(w))).toEqual(['Laptop', 'Tablet', 'Phone', '612 px'])
    expect([pageName(412, 48), pageName(320, 48)]).toEqual(['Phone', '320 px'])
    expect([390, 700, 1280].map((w) => pageHeight(w))).toEqual([844, 1180, 800])
  })
  it('follows the edge at twice the pointer, catches on the named sizes and stops at the ends', () => {
    expect(dragWidth(1280, -100, 0.5)).toBe(880)
    expect(dragWidth(1280, -444, 1)).toBe(390)       // 392 px: close enough to a phone
    expect([dragWidth(390, -900, 1), dragWidth(1280, 5000, 1)]).toEqual([320, 1920])
  })
  it('takes any sane width from a link and nothing else', () => {
    const def = schema.doc.params.width
    expect(coerce(def, 390.4)).toEqual({ ok: true, value: 390 })
    expect([coerce(def, 5), coerce(def, 1e9)]).toEqual([{ ok: true, value: 280 }, { ok: true, value: 2560 }])
    expect(coerce(def, 'wide').ok).toBe(false)
  })
})

describe('where someone is looking is not part of the design', () => {
  it('undo, redo and reset leave the size alone', () => {
    const s = make()
    s.patch({ radius: 20 }); s.replace({ width: 390 }, { history: false }); s.patch({ radius: 4 })
    s.undo(); expect(s.values()).toEqual({ radius: 20, width: 390 })
    s.undo(); expect(s.values()).toEqual({ radius: 14, width: 390 })
    expect(s.canUndo()).toBe(false)
    s.replace({ width: 820 }, { history: false }); s.redo(); expect(s.values()).toEqual({ radius: 20, width: 820 })
    s.reset(); expect(s.values()).toEqual({ radius: 14, width: 820 })
    s.reset(['width']); expect(s.values().width).toBe(1280)
  })
  it('a version doesn’t hold it; a link does', () => {
    const s = make()
    expect(pickKeys(s)).toEqual(['radius'])
    s.replace({ width: 390 }, { history: false })
    expect(s.toJSON({ changedOnly: true, shareable: true })).toEqual({ width: 390 })
  })
})

describe('a note says the size it was written at', () => {
  let roots: Root[] = []
  beforeEach(() => { localStorage.clear(); history.replaceState(null, '', '/'); vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('no notes server')))) })
  afterEach(() => { act(() => roots.forEach((r) => r.unmount())); roots = []; document.body.innerHTML = ''; vi.unstubAllGlobals(); history.replaceState(null, '', '/') })
  const tool = (params: ReturnType<typeof make>) => {
    const out: { page?: PageView; queue?: NoteQueue } = {}
    const r = createRoot(document.body.appendChild(document.createElement('div'))); roots.push(r)
    act(() => r.render(createElement(() => { out.page = usePage(params, { client: false }); out.queue = useNoteQueue(params, undefined, undefined, out.page); return null })))
    return { page: () => out.page!, queue: () => out.queue! }
  }

  it('in the note and in the prompt, and it isn’t counted as a change', () => {
    const params = make(), t = tool(params)
    act(() => t.page().show(390)); expect(t.page().label).toBe('Phone')
    act(() => { const id = t.queue().add('hero', { x: 0.5, y: 0.5 }); t.queue().write(id, 'Too big') })
    const { snapshot } = t.queue().drafts[0]
    expect(snapshot.view).toMatchObject({ width: 390, height: 844, page: 'Phone' })
    expect(snapshot.changed).toEqual({}); expect(snapshot.values).toMatchObject({ width: 390 })
    expect(formatNotePrompt({ kind: 'comment', text: 'Too big', snapshot })).toContain('seen at phone size (390 × 844)')
  })
  it('a comment that comes by link brings the phone it was seen on, whatever the designer is looking at', () => {
    const params = make()
    history.replaceState(null, '', packComments('/#', [{ t: 'hero', x: 0, y: 0, s: 'Too big', w: 412, h: 780 }]))
    const t = tool(params)
    expect(t.queue().drafts[0].snapshot.view).toMatchObject({ width: 412, height: 780, page: 'Phone' })
    expect(params.values().width).toBe(1280)
  })
  it('a size that makes no sense in a link is dropped, not the comment', () => {
    const link = (c: object) => `https://x.example/#notes=${btoa(JSON.stringify([{ t: 'a', x: 0, y: 0, s: 'ok', ...c }]))}`
    expect(unpackComments(link({ w: 412, h: 780 })).comments[0]).toMatchObject({ w: 412, h: 780 })
    for (const c of [{ w: 5, h: 780 }, { w: 412 }, { w: '412', h: 1e9 }]) expect(unpackComments(link(c)).comments).toEqual([{ t: 'a', x: 0, y: 0, s: 'ok' }])
  })
})
