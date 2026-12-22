import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createParams } from '@kit/core/params'
import { defineSchema, folder, p } from '@kit/core/schema'
import { changePiece, listPieces, nextId, nextName, orderOf, pruneEdits, restack, type PieceChanges, type PieceEdits } from '@kit/shell/piece-list'
import { usePieces, type Pieces } from '@kit/shell/pieces'

const START = [{ id: 'disc', name: 'Disc', x: 10, y: 20 }, { id: 'bar', name: 'Bar', x: 0, y: 50 }, { id: 'band', name: 'Band', x: 5, y: 60 }]
const ids = (e: PieceEdits, declared = START) => orderOf(declared, e).join(' ')

describe('the list of pieces', () => {
  it('is the declared one until something changes', () => {
    expect(ids({})).toBe('disc bar band')
    expect(pruneEdits(START, { order: ['disc', 'bar', 'band'], gone: [], added: {} })).toEqual({})
  })
  it('gives a piece added to the code later its declared place in a document already edited', () => {
    const later = [START[0], { id: 'dot', name: 'Dot', x: 0, y: 0 }, START[1], START[2]]
    expect(ids({ order: ['band', 'disc', 'bar'] }, later)).toBe('band disc dot bar')
    expect(ids({ order: ['band'] }, [{ id: 'new', name: 'New', x: 0, y: 0 }, START[2]])).toBe('new band')
  })
  it('forgets pieces that left the code, and keeps deleted ones out', () => {
    expect(ids({ order: ['ghost', 'bar', 'disc', 'band'], gone: ['disc'] })).toBe('bar band')
  })
  it('puts the changes over each piece, never over its id', () => {
    const [disc] = listPieces(START, { disc: { x: 99, id: 'other' } }, {})
    expect(disc).toEqual({ id: 'disc', name: 'Disc', x: 99, y: 20 })
  })
  it('survives nonsense from a link', () => {
    const bad = { order: 'disc', gone: [3, null], added: { a: null, b: { name: 'B' }, c: { id: 'zzz', name: 'C', x: 1, y: 2 } } } as unknown as PieceEdits
    expect(ids(bad)).toBe('disc bar band c')
    expect(listPieces(START, 'nope', bad).at(-1)).toEqual({ id: 'c', name: 'C', x: 1, y: 2 })
  })
  it('keeps only what differs, so a piece put back reads as unchanged', () => {
    const moved = changePiece({}, START[0], { x: 40, y: 20 })
    expect(moved).toEqual({ disc: { x: 40 } })
    expect(changePiece(moved, START[0], { x: 10 })).toEqual({})
  })
  it('restacks, names and numbers', () => {
    expect(restack(['a', 'b', 'c'], 'a', Infinity)).toEqual(['b', 'c', 'a'])
    expect(restack(['a', 'b', 'c'], 'c', -1)).toEqual(['c', 'a', 'b'])
    expect(restack(['a'], 'x', 0)).toEqual(['a'])
    expect(nextName('Text 2', ['Text', 'Text 2'])).toBe('Text 3')
    const id = nextId('text', [], 5e12)
    expect(nextId('text', [id], 5e12)).not.toBe(id)
  })
})

;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true
const schema = defineSchema({ doc: folder('Document', { over: p.data<PieceChanges>({}), pieces: p.data<PieceEdits>({}) }) })
let root: Root | null = null, n = 0
beforeEach(() => { localStorage.clear(); vi.useFakeTimers() })
afterEach(() => { act(() => root?.unmount()); root = null; vi.useRealTimers() })

function harness(client = false) {
  const params = createParams(schema, { id: `pieces${++n}`, url: false })
  const out: { pieces: Pieces; selected: string | null; tool: string } = { pieces: null as never, selected: null, tool: 'select' }
  const H = () => {
    out.pieces = usePieces(params, { declared: START, add: { text: (at) => ({ name: 'Text', ...at }) }, selected: out.selected, onSelect: (id) => { out.selected = id }, tool: out.tool, onTool: (t) => { out.tool = t }, client })
    return null
  }
  root = createRoot(document.createElement('div'))
  const render = () => act(() => root!.render(createElement(H)))
  render()
  const key = (k: string, more = {}) => { act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...more })) }); render() }
  return { params, out, render, key, order: () => out.pieces.list.map((q) => q.id).join(' '), steps: () => params.getState().past.length }
}

describe('usePieces', () => {
  it('a run of arrow keys is one undo step', () => {
    const h = harness()
    h.out.selected = 'disc'; h.render()
    h.key('ArrowRight'); h.key('ArrowRight'); h.key('ArrowDown', { shiftKey: true })
    expect(h.out.pieces.piece).toMatchObject({ x: 12, y: 30 })
    expect(h.steps()).toBe(0)
    act(() => { vi.advanceTimersByTime(1100) })
    expect(h.steps()).toBe(1)
    act(() => { h.params.undo() }); h.render()
    expect(h.out.pieces.piece).toMatchObject({ x: 10, y: 20 })
  })
  it('restacks with [ and ], one step each', () => {
    const h = harness()
    h.out.selected = 'disc'; h.render()
    h.key(']'); expect(h.order()).toBe('bar disc band')
    h.key('}', { code: 'BracketRight', shiftKey: true }); expect(h.order()).toBe('bar band disc')
    h.key('['); h.key('['); expect(h.order()).toBe('disc bar band')
    expect(h.params.values().pieces).toEqual({})
    expect(h.steps()).toBe(4)
  })
  it('adds in front, selects it, and goes back to the select tool', () => {
    const h = harness()
    h.out.tool = 'text'; h.render()
    act(() => { h.out.pieces.add('text', { x: 3.4, y: 8 }) }); h.render()
    expect(h.out.tool).toBe('select')
    expect(h.out.pieces.piece).toMatchObject({ name: 'Text', x: 3, y: 8 })
    expect(h.order().split(' ').at(-1)).toBe(h.out.selected)
    act(() => { h.out.pieces.add('text', { x: 0, y: 0 }) }); h.render()
    expect(h.out.pieces.piece?.name).toBe('Text 2')
    act(() => { h.params.undo(); h.params.undo() }); h.render()
    expect(h.order()).toBe('disc bar band')
    expect(h.out.pieces.piece).toBeNull()
  })
  it('duplicates right above the original, with its changes, and deletes either kind', () => {
    const h = harness()
    act(() => { h.out.pieces.move('disc', 40, 40); h.out.pieces.duplicate('disc') }); h.render()
    expect(h.out.pieces.list.map((q) => q.name)).toEqual(['Disc', 'Disc 2', 'Bar', 'Band'])
    expect(h.out.pieces.piece).toMatchObject({ x: 56, y: 56 })
    h.key('Backspace'); expect(h.order()).toBe('disc bar band'); expect(h.out.selected).toBeNull()
    act(() => { h.out.pieces.remove('disc') }); h.render()
    expect(h.order()).toBe('bar band'); expect(h.params.values().over).toEqual({})
    act(() => { h.params.undo() }); h.render()
    expect(h.out.pieces.list[0]).toMatchObject({ id: 'disc', x: 40 })
  })
  it('gives the client nothing to grab', () => {
    const h = harness(true)
    h.out.selected = 'disc'; h.out.tool = 'text'; h.render()
    h.key('ArrowRight'); h.key('Backspace')
    expect(h.out.pieces.hand).toBeUndefined()
    expect(h.out.pieces.commands).toEqual([])
    expect(h.params.values()).toEqual({ over: {}, pieces: {} })
  })
})
