import { beforeEach, describe, expect, it } from 'vitest'
import { createParams } from '@kit/core/params'
import { defineSchema, folder, p } from '@kit/core/schema'
import { captureSnapshot } from '@kit/core/notes'
import { boardTiles, formatPicksPrompt, fullVersion, listPicks, nextPickName, pickKeys, pickLetter, pickSnapshot, placeKeys, readPickStore, versionOf, EMPTY_PICKS, type PickStore } from '@kit/shell/pick-list'

const schema = defineSchema({
  look: folder('Look', {
    accent: p.select('ink', ['ink', 'blue', 'orange']),
    radius: p.number(14, { min: 0, max: 28, step: 1, label: 'Corner radius' }),
    secret: p.text('x', { share: false }),
  }),
  doc: folder('Document', {
    screen: p.select('cart', ['cart', 'pay']),
    over: p.data<Record<string, { label?: string }>>({}),
  }),
})
let n = 0
const make = () => createParams(schema, { id: `picks${++n}`, url: false })
const OPTIONS = [{ name: 'Plain', values: {} }, { name: 'Soft', values: { accent: 'blue', radius: 22 } }]

beforeEach(() => localStorage.clear())

describe('what a version holds', () => {
  it('covers every shareable value by default, the named keys when given, and never the excepted ones', () => {
    const s = make()
    expect(pickKeys(s)).toEqual(['accent', 'radius', 'screen', 'over'])
    expect(pickKeys(s, { except: ['screen'] })).toEqual(['accent', 'radius', 'over'])
    expect(pickKeys(s, { keys: ['radius', 'secret', 'nope'] })).toEqual(['radius'])
  })

  it('is complete: the given values where they fit their control, the defaults elsewhere', () => {
    const s = make()
    const keys = pickKeys(s, { except: ['screen'] })
    expect(fullVersion(s, keys, { radius: 22 })).toEqual({ accent: 'ink', radius: 22, over: {} })
    expect(fullVersion(s, keys, { radius: 999, accent: 'purple', screen: 'pay', junk: 1 })).toEqual({ accent: 'ink', radius: 28, over: {} })
  })
})

describe('the list', () => {
  it('puts the tool’s options first, then the person’s picks, and marks the one on the canvas', () => {
    const s = make()
    const keys = pickKeys(s, { except: ['screen'] })
    const store: PickStore = { own: [{ name: 'Pick A', values: { accent: 'orange', radius: 14, over: {} }, at: '' }], stars: ['Soft'], sent: { Soft: 'note-1' } }
    const list = listPicks(store, OPTIONS, s, keys, s.values())
    expect(list.map((x) => [x.name, x.star, x.own, x.current, x.sent])).toEqual([['Plain', false, false, true, false], ['Soft', true, false, false, true], ['Pick A', true, true, false, false]])
    s.patch({ accent: 'orange' })
    expect(listPicks(store, OPTIONS, s, keys, s.values()).find((x) => x.current)?.name).toBe('Pick A')
  })

  it('ignores the values a version does not hold: moving to another screen leaves the same version current', () => {
    const s = make()
    const keys = pickKeys(s, { except: ['screen'] })
    s.patch({ screen: 'pay' })
    expect(listPicks(EMPTY_PICKS, OPTIONS, s, keys, s.values()).find((x) => x.current)?.name).toBe('Plain')
  })

  it('prefers the person’s own pick when it holds the same values as an option', () => {
    const s = make()
    const keys = pickKeys(s)
    const store: PickStore = { own: [{ name: 'Pick A', values: fullVersion(s, keys, {}), at: '' }], stars: [], sent: {} }
    expect(listPicks(store, OPTIONS, s, keys, s.values()).find((x) => x.current)?.name).toBe('Pick A')
  })

  it('adds the canvas’s own state to the board only when it is none of the versions', () => {
    const s = make()
    const keys = pickKeys(s, { except: ['screen'] })
    expect(boardTiles(listPicks(EMPTY_PICKS, OPTIONS, s, keys, s.values()), keys, s.values()).map((x) => x.name)).toEqual(['Plain', 'Soft'])
    s.patch({ radius: 3 })
    const tiles = boardTiles(listPicks(EMPTY_PICKS, OPTIONS, s, keys, s.values()), keys, s.values())
    expect(tiles.map((x) => x.name)).toEqual(['Now', 'Plain', 'Soft'])
    expect(tiles[0]).toMatchObject({ now: true, current: true, star: false, values: { accent: 'ink', radius: 3, over: {} } })
  })

  it('names a new pick with the first free letter', () => {
    expect(nextPickName([])).toBe('Pick A')
    expect(nextPickName(['Plain', 'Pick A', 'Pick C'])).toBe('Pick B')
    expect([1, 26, 27, 52, 53].map(pickLetter)).toEqual(['A', 'Z', 'AA', 'AZ', 'BA'])
  })
})

describe('what the browser kept', () => {
  it('reads back only what fits: bad shapes dropped, values refitted to today’s schema, one pick per name', () => {
    const s = make()
    const keys = pickKeys(s, { except: ['screen'] })
    const raw = { own: [{ name: 'Pick A', values: { radius: 400, gone: true }, at: 'then' }, { name: 'Pick A', values: {} }, { name: '', values: {} }, 'nope', { name: 'Pick B' }], stars: ['Soft', 'Soft', 7], sent: { Soft: 'note-1', bad: 3 } }
    expect(readPickStore(raw, s, keys)).toEqual({ own: [{ name: 'Pick A', values: { accent: 'ink', radius: 28, over: {} }, at: 'then' }], stars: ['Soft'], sent: { Soft: 'note-1' } })
    expect(readPickStore('junk', s, keys)).toEqual(EMPTY_PICKS)
    expect(readPickStore(null, s, keys)).toEqual(EMPTY_PICKS)
  })
})

describe('a pick, as the agent gets it', () => {
  it('describes the version, not the canvas: its values, its link, and only the changes a version holds', () => {
    const s = make()
    const keys = pickKeys(s, { except: ['screen'] })
    s.patch({ screen: 'pay', radius: 3 }) // where the person happens to be
    const snap = pickSnapshot(s, keys, { name: 'Soft', values: fullVersion(s, keys, OPTIONS[1].values) })
    expect(Object.keys(snap.changed)).toEqual(['accent', 'radius'])
    expect(snap.changed.radius).toMatchObject({ value: 22, default: 14, label: 'Corner radius' })
    expect(snap.values).toMatchObject({ accent: 'blue', radius: 22, screen: 'pay' })
    expect(snap.values).not.toHaveProperty('secret')
    expect(snap.pick).toEqual({ name: 'Soft', keys })
    expect(snap.steps).toEqual([])
    expect(s.values().radius).toBe(3) // describing a version never moves the canvas
    expect(snap.url).toBe(s.shareURL({ accent: 'blue', radius: 22, over: {} }))
    expect(snap.url).not.toBe(s.shareURL())
  })

  it('leaves an ordinary snapshot as it was', () => {
    const s = make()
    s.setValue('radius', 20, { label: 'Corner radius' })
    const snap = captureSnapshot({ params: s })
    expect(snap.steps).toEqual(['Corner radius'])
    expect(snap.pick).toBeUndefined()
    expect(snap.url).toBe(s.shareURL())
  })

  it('reads as a prompt: one pick is the one, several are a shortlist', () => {
    const s = make()
    const keys = pickKeys(s, { except: ['screen'] })
    const soft = { name: 'Soft', snapshot: pickSnapshot(s, keys, { name: 'Soft', values: fullVersion(s, keys, OPTIONS[1].values) }) }
    const plain = { name: 'Plain', snapshot: pickSnapshot(s, keys, { name: 'Plain', values: fullVersion(s, keys, {}) }) }
    const one = formatPicksPrompt('checkout', [soft])
    expect(one).toContain('1. Soft\n- Accent (`accent`): "blue" (default "ink")\n- Corner radius (`radius`): 22 (default 14)\nOpen it: ')
    expect(one).toContain('make these values the defaults')
    const two = formatPicksPrompt('checkout', [plain, soft])
    expect(two).toContain('The 2 versions I starred in checkout')
    expect(two).toContain('1. Plain\n- (the defaults)')
    expect(two).toContain('shortlist')
  })

  it('keeps the same keys read off the canvas', () => {
    expect(versionOf(['a', 'b'], { a: 1, b: 2, c: 3 })).toEqual({ a: 1, b: 2 })
  })
})

describe('where a pick was starred', () => {
  it('is the named keys a version doesn’t hold', () => {
    const s = make()
    const keys = pickKeys(s, { except: ['screen'] })
    expect(placeKeys(s, ['screen', 'screen', 'radius', 'nope'], keys)).toEqual(['screen'])
    expect(placeKeys(s, undefined, keys)).toEqual([])
  })

  it('is kept by the browser when it fits, with a playhead that is a time', () => {
    const s = make()
    const keys = pickKeys(s, { except: ['screen'] })
    const raw = { own: [
      { name: 'Pick A', values: {}, at: '', where: { screen: 'pay' }, t: 240.4 },
      { name: 'Pick B', values: {}, at: '', where: { screen: 'gone' }, t: -5 },
      { name: 'Pick C', values: {}, at: '', where: 'pay', t: 'soon' },
    ], stars: [], sent: {} }
    const own = readPickStore(raw, s, keys, ['screen']).own
    expect(own.map((p) => [p.name, p.where, p.t])).toEqual([['Pick A', { screen: 'pay' }, 240], ['Pick B', { screen: 'cart' }, undefined], ['Pick C', undefined, undefined]])
    expect(readPickStore(raw, s, keys).own[0]).not.toHaveProperty('where') // a tool that keeps no place reads none
  })

  it('travels in the list, and to the agent: the link opens that screen at that playhead, `changed` stays the look', () => {
    const s = make()
    const keys = pickKeys(s, { except: ['screen'] })
    const store: PickStore = { own: [{ name: 'Pick A', values: fullVersion(s, keys, { radius: 3 }), at: '', where: { screen: 'pay' }, t: 240 }], stars: [], sent: {} }
    const [a] = listPicks(store, [], s, keys, s.values())
    expect(a).toMatchObject({ where: { screen: 'pay' }, t: 240 })
    const snap = pickSnapshot(s, keys, a)
    expect(snap.values).toMatchObject({ screen: 'pay', radius: 3 })
    expect(snap.t).toBe(240)
    expect(Object.keys(snap.changed)).toEqual(['radius'])
    expect(snap.url).toBe(s.shareURL({ screen: 'pay', radius: 3 }))
    expect(s.values().screen).toBe('cart')
  })
})
