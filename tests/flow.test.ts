import { describe, expect, it } from 'vitest'
import { choiceKind } from '@kit/shell/Controls'
import { rulerStep } from '@kit/shell/MotionDock'
import { defineFlow, goesBack, layoutFlow, mainPath, nextFrom, transitionLanes, transitionLength, type Flow, type TransitionSpec } from '@kit/shell/flow'

const screens = ['cart', 'address', 'pay', 'done', 'declined'].map((id) => ({ id, name: id[0].toUpperCase() + id.slice(1) }))
const checkout: Flow = defineFlow({
  start: 'cart',
  screens,
  links: [
    { from: 'cart', on: 'cart.cta', to: 'address', label: 'Checkout' },
    { from: 'address', on: 'address.cta', to: 'pay' },
    { from: 'pay', on: 'pay.cta', to: 'done' },
    { from: 'done', on: 'done.cta', to: 'cart' },
    { from: 'declined', on: 'declined.cta', to: 'pay' },
    { from: 'address', on: 'address.back', to: 'cart' },
    { from: 'pay', on: 'pay.back', to: 'address' },
    { from: 'pay', on: 'pay.applepay', to: 'declined' },
  ],
})

describe('a flow, declared once', () => {
  it('drops links to screens that are not declared, and falls back to the first screen as the start', () => {
    const f = defineFlow({ start: 'nowhere', screens: screens.slice(0, 2), links: [{ from: 'cart', on: 'a', to: 'address' }, { from: 'cart', on: 'b', to: 'ghost' }, { from: 'ghost', on: 'c', to: 'cart' }] })
    expect(f.start).toBe('cart')
    expect(f.links).toEqual([{ from: 'cart', on: 'a', to: 'address' }])
  })

  it('lays the map out in steps from the start; a branch takes the next row', () => {
    expect(layoutFlow(checkout)).toEqual({ cart: { col: 0, row: 0 }, address: { col: 1, row: 0 }, pay: { col: 2, row: 0 }, done: { col: 3, row: 0 }, declined: { col: 3, row: 1 } })
  })

  it('re-lays itself when a link changes, and gives unreachable screens a row of their own', () => {
    const skip = defineFlow({ ...checkout, links: checkout.links.map((l) => (l.on === 'cart.cta' ? { ...l, to: 'pay' } : l)) })
    const at = layoutFlow(skip)
    expect(at.pay).toEqual({ col: 1, row: 0 })
    expect(at.address.col).toBe(2) // only reachable from Pay's back arrow now
    const island = defineFlow({ start: 'cart', screens, links: [{ from: 'cart', on: 'x', to: 'address' }] })
    const far = layoutFlow(island)
    expect([far.pay, far.done, far.declined]).toEqual([{ col: 0, row: 1 }, { col: 1, row: 1 }, { col: 2, row: 1 }])
  })

  it('knows the happy path, where next leads, and which way is back', () => {
    const at = layoutFlow(checkout)
    expect(mainPath(checkout, at)).toEqual(['cart', 'address', 'pay', 'done'])
    expect(nextFrom(checkout, 'address', at)?.to).toBe('pay') // forward wins over the back arrow
    expect(nextFrom(checkout, 'done', at)?.to).toBe('cart') // nothing forward: its only link
    expect(nextFrom(checkout, 'declined', at)?.to).toBe('pay')
    expect(goesBack(at, 'pay', 'address')).toBe(true)
    expect(goesBack(at, 'address', 'pay')).toBe(false)
    expect(goesBack(at, 'done', 'cart')).toBe(true)
  })

  it('takes the main path from the order the screens are declared in, wherever the triggers sit', () => {
    // the branch's trigger comes first on its screen (a card above the main button), and its link is given first
    const booking = defineFlow({
      start: 'service',
      screens: ['service', 'time', 'confirm', 'booked', 'taken'].map((id) => ({ id, name: id })),
      links: [
        { from: 'service', on: 'service.cta', to: 'time' },
        { from: 'time', on: 'time.nextfree', to: 'taken' },
        { from: 'time', on: 'time.cta', to: 'confirm' },
        { from: 'confirm', on: 'confirm.cta', to: 'booked' },
        { from: 'taken', on: 'taken.cta', to: 'time' },
      ],
    })
    const at = layoutFlow(booking)
    expect(mainPath(booking, at)).toEqual(['service', 'time', 'confirm', 'booked'])
    expect(nextFrom(booking, 'time', at)?.to).toBe('confirm')
    expect(at.confirm).toEqual({ col: 2, row: 0 })
    expect(at.taken).toEqual({ col: 2, row: 1 })
  })

  it('stops a happy path that would loop', () => {
    const loop = defineFlow({ start: 'cart', screens: screens.slice(0, 2), links: [{ from: 'cart', on: 'a', to: 'address' }, { from: 'address', on: 'b', to: 'cart' }] })
    expect(mainPath(loop)).toEqual(['cart', 'address'])
  })
})

describe('motion between screens', () => {
  const base: TransitionSpec = { kind: 'rise', dur: 360, stagger: 60, dist: 16, ease: 'ease' }
  const pieces = [{ id: 'a', label: 'Header' }, { id: 'b', label: 'Form' }, { id: 'c', label: 'Button' }]

  it('measures a transition from the same numbers that animate it', () => {
    expect(transitionLength(base, 3)).toBe(480)
    expect(transitionLength({ ...base, kind: 'push' }, 3)).toBe(360)
    expect(transitionLength({ ...base, kind: 'fade' }, 9)).toBe(360)
    expect(transitionLength({ ...base, kind: 'none' }, 3)).toBe(0)
    expect(transitionLength(base, 0)).toBe(360)
  })

  it('keeps the timeline ruler readable however long the motion', () => {
    expect(rulerStep(540)).toBe(200) // a screen arriving: 0, 0.2s, 0.4s, 0.6s
    expect(rulerStep(2000)).toBe(200)
    expect(rulerStep(8000)).toBe(1000) // an 8 s loop: nine ticks, not forty-one
    expect(rulerStep(45_000)).toBe(5000)
    for (const total of [0, 300, 2400, 8000, 60_000, 3_600_000]) expect(total / rulerStep(total)).toBeLessThanOrEqual(10)
  })

  it('draws lanes for it: one per piece when they rise, the two screens when they trade places, none for a cut', () => {
    expect(transitionLanes(base, pieces)).toEqual([{ id: 'a', label: 'Header', start: 0, end: 360 }, { id: 'b', label: 'Form', start: 60, end: 420 }, { id: 'c', label: 'Button', start: 120, end: 480 }])
    expect(transitionLanes({ ...base, kind: 'push' }, pieces, 'Cart', 'Address')).toEqual([{ id: 'from', label: 'Cart leaves', start: 0, end: 360 }, { id: 'to', label: 'Address arrives', start: 0, end: 360 }])
    expect(transitionLanes({ ...base, kind: 'fade' }, pieces, undefined, 'Cart')).toEqual([{ id: 'to', label: 'Cart arrives', start: 0, end: 360 }])
    expect(transitionLanes({ ...base, kind: 'none' }, pieces)).toEqual([])
  })
})

describe('how a select is drawn', () => {
  it('puts up to three short choices beside the name', () => {
    expect(choiceKind(['Phone', 'Web'], 'Frame')).toBe('beside')
    expect(choiceKind(['Light', 'Dark'], 'Appearance')).toBe('beside')
    expect(choiceKind(['Left', 'Centre', 'Right'], 'Align')).toBe('beside')
  })
  it('gives four or five short choices the whole row instead of hiding them in a menu', () => {
    expect(choiceKind(['Disc', 'Wound', 'Hole', 'Off'], 'Wheels')).toBe('across')
    expect(choiceKind(['None', 'Breathe', 'Wind', 'Tour'], 'Grow')).toBe('across')
    expect(choiceKind(['XS', 'S', 'M', 'L', 'XL'], 'Size')).toBe('across')
  })
  it('moves three choices across the row when they would crowd the name', () => {
    expect(choiceKind(['Top', 'Centre', 'Bottom'], 'Vertical position')).toBe('across')
    expect(choiceKind(['Top left', 'Centred', 'Bottom right'], 'Position')).toBe('menu') // too long even across
  })
  it('opens a menu when the choices are many or long', () => {
    expect(choiceKind(['Cart', 'Address', 'Pay', 'Done', 'Declined', 'Nowhere'], 'Goes to')).toBe('menu')
    expect(choiceKind(['Order confirmed', 'Payment declined', 'Address', 'Cart'], 'Starts at')).toBe('menu')
  })
  it('does what the schema asks when it asks', () => {
    expect(choiceKind(['Phone', 'Web'], 'Frame', 'dropdown')).toBe('menu')
    expect(choiceKind(['Order confirmed', 'Payment declined', 'Address', 'Cart'], 'Starts at', 'segmented')).toBe('across')
  })
})
