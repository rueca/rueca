import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createParams } from '@kit/core/params'
import { defineSchema, folder, p } from '@kit/core/schema'
import { formatNotePrompt } from '@kit/core/notes'
import { usePicks, type Picks } from '@kit/shell/picks'
import { useNotes } from '@kit/shell/notes'
import { packComments, unpackComments } from '@kit/shell/link-notes'
import { rebase, type PickOption, type Tunings } from '@kit/shell/pick-list'
import { Shell, type ShellProps } from '@kit/shell/Shell'
import { useClientMode, useHistoryHotkeys } from '@kit/shell/tool'

;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true
type Over = Record<string, Record<string, unknown>>
const schema = defineSchema({
  look: folder('Look', { accent: p.color('#111111'), radius: p.number(14, { min: 0, max: 28, step: 1 }) }),
  doc: folder('Document', { over: p.data<Over>({}), tuned: p.data<Tunings>({}) }),
})
const OPTIONS: PickOption[] = [
  { name: 'Plain', values: {} },
  { name: 'Morning', values: { accent: '#ffcc00', over: { head: { size: 108 }, button: { corner: 0 } } } },
  { name: 'Late', values: { accent: '#222244', radius: 4 } },
]
let n = 0
const make = (id = `dir${++n}`) => createParams(schema, { id, url: false })

let roots: Root[] = []
beforeEach(() => { localStorage.clear(); history.replaceState(null, '', '/'); vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('no notes server')))) })
afterEach(() => { act(() => roots.forEach((r) => r.unmount())); roots = []; document.body.innerHTML = ''; vi.restoreAllMocks(); vi.unstubAllGlobals(); history.replaceState(null, '', '/') })
const mount = (H: () => any) => { const el = document.body.appendChild(document.createElement('div')); const r = createRoot(el); roots.push(r); act(() => r.render(createElement(H))); return el }

function tool(params: ReturnType<typeof make>, options = OPTIONS) {
  const out: { picks?: Picks; notes?: ReturnType<typeof useNotes> } = {}
  mount(() => {
    out.picks = usePicks(params, { options })
    out.notes = useNotes(params, { picks: out.picks, client: false, tool: 'select', onTool: () => {}, showPins: false, labelFor: (t) => t, onGo: () => {} })
    return null
  })
  return { picks: () => out.picks!, notes: () => out.notes!, row: (name: string) => out.picks!.list.find((x) => x.name === name)!, open: (name: string) => act(() => out.picks!.open(name)) }
}

describe('a direction keeps what was changed on it', () => {
  it('from the very first one, there and back, and each switch is one undo step', () => {
    const params = make(), t = tool(params)
    act(() => { params.patch({ radius: 20 }) })                          // Plain, never opened by hand
    expect(t.row('Plain')).toMatchObject({ current: true, tuned: ['radius'] })
    t.open('Morning')
    expect(params.values()).toMatchObject({ accent: '#ffcc00', radius: 14 })
    act(() => { params.patch({ accent: '#ff0000' }) })
    t.open('Late'); t.open('Plain')
    expect(params.values()).toMatchObject({ accent: '#111111', radius: 20 })
    t.open('Morning')
    expect(params.values().accent).toBe('#ff0000')
    act(() => { params.undo() })
    expect(params.values()).toMatchObject({ accent: '#111111', radius: 20 })
    expect(t.picks().version()).toEqual({ name: 'Plain', tuned: ['radius'] })
  })

  it('holds only the difference, and not when a piece is changed and changed back', () => {
    const params = make(), t = tool(params)
    t.open('Morning')
    act(() => { params.patch({ over: { button: { corner: 0 }, head: { size: 108 } } }) })   // the same, written in another order
    expect(t.row('Morning').tuned).toBeUndefined()
    act(() => { params.patch({ over: { button: { corner: 8 }, head: { size: 108 } } }) })
    t.open('Plain')
    expect(params.values().tuned).toEqual({ at: 'Plain', of: { Morning: { over: { button: { corner: 8 }, head: { size: 108 } } } } })
  })

  it('goes back to how it was built on its own, open or not', () => {
    const params = make(), t = tool(params)
    act(() => { params.patch({ radius: 20 }) })
    t.open('Late')
    act(() => { params.patch({ radius: 9 }) })
    act(() => t.picks().reset('Plain'))
    expect(t.row('Plain').tuned).toBeUndefined()
    expect(params.values().radius).toBe(9)
    act(() => t.picks().reset('Late'))
    expect(params.values().radius).toBe(4)
    act(() => { params.undo() })
    expect(params.values().radius).toBe(9)
  })

  it('travels in a link, on the direction it was sent from', () => {
    const params = make(), t = tool(params)
    act(() => { params.patch({ radius: 20 }) })
    t.open('Late')
    const theirs = make(); theirs.patch(params.toJSON({ changedOnly: true, shareable: true }) as object)
    const c = tool(theirs)
    expect(c.picks().version()?.name).toBe('Late')
    c.open('Plain')
    expect(theirs.values().radius).toBe(20)
  })

  it('a star on a changed one keeps a copy, and the direction goes on from there', () => {
    const params = make(), t = tool(params)
    t.open('Morning')
    act(() => { params.patch({ radius: 20 }) })
    act(() => t.picks().star())
    expect(t.row('Pick A')).toMatchObject({ star: true, current: true })
    act(() => { params.patch({ radius: 25 }) })
    expect(t.picks().current?.name).toBe('Morning')
    t.open('Pick A')
    expect(params.values().radius).toBe(20)
    act(() => { params.patch({ radius: 1 }) })
    expect(t.picks().version()).toEqual({ name: 'Pick A', tuned: ['radius'] })
    t.open('Morning')
    expect(params.values().radius).toBe(25)                              // the pick's changes never became Morning's
  })

  it('a starred one is sent again once it has changed', async () => {
    vi.spyOn(navigator, 'clipboard', 'get').mockReturnValue({ writeText: () => Promise.resolve() } as unknown as Clipboard)
    const params = make(), t = tool(params)
    act(() => t.picks().toggle('Late'))
    await act(async () => { await t.picks().send() })
    expect(t.row('Late').sent).toBe(true)
    t.open('Late')
    act(() => { params.patch({ radius: 9 }) })
    expect(t.picks().unsent).toBe(1)
  })

  it('takes nothing it does not know from a link', () => {
    const params = make(), t = tool(params)
    act(() => { params.patch({ tuned: { at: 'Gone', of: { Gone: { radius: 1 }, Late: { radius: 999, junk: 1 }, Plain: 'x' } } as never }) })
    expect(t.picks().version()?.name).toBe('Plain')
    t.open('Late')
    expect(params.values()).toMatchObject({ radius: 28 })
    expect(params.values()).not.toHaveProperty('junk')
  })
})

describe('a direction changed in the code', () => {
  it('reaches the canvas and the kept changes, under the person’s own', () => {
    const id = `code${++n}`, params = make(id), t = tool(params)
    act(() => { params.patch({ radius: 20 }) })
    t.open('Morning')
    act(() => { params.patch({ over: { head: { size: 90 }, button: { corner: 0 } } }) })
    const steps = params.getState().past.length
    act(() => roots.forEach((r) => r.unmount())); roots = []
    // the agent: a new accent and corner on Morning, a new accent on Plain
    const next = [{ name: 'Plain', values: { accent: '#333333' } }, { name: 'Morning', values: { accent: '#ffee00', over: { head: { size: 108 }, button: { corner: 6 } } } }, OPTIONS[2]]
    const u = tool(params, next)
    expect(params.values()).toMatchObject({ accent: '#ffee00', over: { head: { size: 90 }, button: { corner: 6 } } })
    expect(params.getState().past.length).toBe(steps)
    u.open('Plain')
    expect(params.values()).toMatchObject({ accent: '#333333', radius: 20 })
  })

  it('merges piece by piece, and what was removed stays removed', () => {
    expect(rebase({ a: 1, b: { x: 1, y: 1 } }, { a: 2, b: { x: 2, y: 2 }, c: 3 }, { a: 1, b: { x: 9, y: 1 } })).toEqual({ a: 2, b: { x: 9, y: 2 }, c: 3 })
    expect(rebase({ a: 1, b: 1 }, { a: 1, b: 2 }, { a: 5 })).toEqual({ a: 5 })
    expect(rebase({ a: 1, b: 1 }, { a: 1 }, { a: 1, b: 1 })).toEqual({ a: 1 })
  })

  it('leaves a client’s link as it was sent', () => {
    const id = `sent${++n}`, params = make(id)
    localStorage.setItem(`studio:${id}:built`, JSON.stringify({ Plain: { accent: '#111111', radius: 3, over: {} } }))
    params.patch({ radius: 3 })
    history.replaceState(null, '', '/#p=x&client')
    tool(params)
    expect(params.values().radius).toBe(3)
  })
})

describe('a comment knows its direction', () => {
  it('carries it in the link', () => {
    const list = [{ t: 'head', x: 0.5, y: 0.5, s: 'Bigger', v: 'Late' }, { t: 'head', x: 0.5, y: 0.5, s: 'Bigger' }]
    expect(unpackComments(packComments('https://demo.example/#p=abc', list)).comments).toEqual(list)
    expect(unpackComments(packComments('https://demo.example/', [{ ...list[0], v: 'x'.repeat(81) }])).comments[0].v).toBeUndefined()
  })

  it('arrives describing that direction as it was sent, wherever the client ended up, and opening it goes there', () => {
    const params = make()
    params.patch({ accent: '#333333', tuned: { at: 'Plain', of: { Late: { radius: 9 } } } })
    const list = [{ t: 'head', x: 0, y: 0, s: 'Love it', v: 'Late' }, { t: 'head', x: 0, y: 0, s: 'Love it', v: 'Plain' }, { t: 'head', x: 0, y: 0, s: 'Hm', v: 'Gone' }]
    history.replaceState(null, '', packComments('/', list))
    const t = tool(params), got = t.notes().queue.notes
    expect(got.map((x) => x.snapshot.version)).toEqual([{ name: 'Late', tuned: ['radius'] }, { name: 'Plain', tuned: ['accent'] }, { name: 'Gone' }])
    expect(got[0].snapshot.changed).toMatchObject({ accent: { value: '#222244' }, radius: { value: 9 } })
    expect(got[0].snapshot.changed).not.toHaveProperty('tuned')
    expect(got[0].snapshot.values?.tuned).toEqual({ at: 'Late', of: { Plain: { accent: '#333333' } } })
    expect(got[1].snapshot.changed).toMatchObject({ accent: { value: '#333333' } })
    expect(t.picks().elsewhere('Late')).toBe(true)
    expect(t.picks().elsewhere('Gone')).toBe(false)
    expect(formatNotePrompt({ kind: 'comment', text: 'x', snapshot: got[0].snapshot })).toContain('version “Late” (changed by hand: radius)')
    act(() => { (t.notes().panel as any).props.onOpen(got[0]) })
    expect(params.values()).toMatchObject({ accent: '#222244', radius: 9 })
  })
})

describe('a client’s link stays closed', () => {
  const params = make()
  const App = () => {
    const { client, forced, setClient } = useClientMode()
    useHistoryHotkeys(params)
    const props: ShellProps = { name: 'T', nav: null, modes: [{ id: 'tweak', label: 'Tweak', panel: null }], mode: 'tweak', onMode: () => {}, tools: [{ id: 'select', label: 'Select', icon: null, hotkey: 'v' }, { id: 'comment', label: 'Comment', icon: null, hotkey: 'c', client: true }], tool: 'select', onTool: tapped, shareMenu: [], present: client, onPresent: setClient, locked: forced, children: null }
    return createElement(Shell, props)
  }
  const tapped = vi.fn()
  const key = (k: string, mod = false) => act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: k, code: k.length === 1 && /[a-z]/.test(k) ? `Key${k.toUpperCase()}` : k, metaKey: mod, ctrlKey: mod, bubbles: true, cancelable: true })) })
  const go = (hash: string) => act(() => { history.replaceState(null, '', hash || '/'); window.dispatchEvent(new HashChangeEvent('hashchange')) })
  const present = (el: Element) => el.querySelector('.rk')!.hasAttribute('data-present')
  // `mod` is ⌘ or Ctrl by platform; a press with both held matches neither, so send the right one
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform)
  const press = (k: string) => act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: k, code: k === '\\' ? 'Backslash' : `Key${k.toUpperCase()}`, metaKey: isMac, ctrlKey: !isMac, bubbles: true, cancelable: true })) })

  it('no button, no Esc, no palette, no undo; comments still work', () => {
    history.replaceState(null, '', '/#p=abc&client')
    params.patch({ radius: 3 })
    const el = mount(App)
    expect(present(el)).toBe(true)
    expect(el.querySelector('.rk-exit')).toBeNull()
    key('Escape'); press('\\'); press('k'); press('z')
    expect(present(el)).toBe(true)
    expect(el.querySelector('.rk-pal')).toBeNull()
    expect(params.values().radius).toBe(3)
    key('c')
    expect(tapped).toHaveBeenLastCalledWith('comment')
  })

  it('a link inside the prototype doesn’t open it, even after a reload; another of our links does', () => {
    history.replaceState(null, '', '/#p=abc&client')
    const el = mount(App)
    go('/#order')
    expect(present(el)).toBe(true)
    expect(location.hash).toBe('#p=abc&client')
    go('/#/elsewhere')
    expect(location.hash).toBe('#/elsewhere')                            // a page of a hash router: Back must work
    go('/#p=abc&notes=xyz')
    expect(present(el)).toBe(false)
    go('/#p=abc&client')
    expect(present(el)).toBe(true)
    expect(el.querySelector('.rk-exit')).toBeNull()
  })

  it('the designer’s own preview keeps its way out, and its keys', () => {
    const el = mount(App)
    act(() => { el.querySelector<HTMLElement>('[aria-label="Present"]')!.click() })
    expect(el.querySelector('.rk-exit')).not.toBeNull()
    params.patch({ radius: 7 }); press('z')
    expect(params.values().radius).not.toBe(7)
    key('Escape')
    expect(present(el)).toBe(false)
  })
})
