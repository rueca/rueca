import { describe, expect, it } from 'vitest'
import { packComments, unpackComments, MAX_LINK_COMMENTS } from '@kit/shell/link-notes'
import { sourceLabel, tidyPath } from '@kit/shell/locate'

describe('comments in a link', () => {
  const one = { t: 'cart.summary', x: 0.5, y: 0.4361, s: 'Can shipping be free over $100? Señor, ¿sí? 👍' }

  it('round-trips, keeps the values in the link and opens the tool, not the client view', () => {
    const link = packComments('https://demo.example/#/checkout&p=abc&client', [one])
    expect(link.startsWith('https://demo.example/#/checkout&p=abc&notes=')).toBe(true)
    expect(link).not.toMatch(/[&#]client/)
    const back = unpackComments(link)
    expect(back.comments).toEqual([{ ...one, y: 0.436 }])
    expect(back.url).toBe('https://demo.example/#/checkout&p=abc')
  })

  it('works on a link with no hash, and replaces comments already in one', () => {
    expect(packComments('https://demo.example/', [one])).toMatch(/^https:\/\/demo\.example\/#notes=/)
    const twice = packComments(packComments('https://demo.example/#p=abc', [one]), [{ ...one, s: 'second' }])
    expect(twice.match(/notes=/g)).toHaveLength(1)
    expect(unpackComments(twice).comments.map((c) => c.s)).toEqual(['second'])
  })

  it('takes nothing from a link it cannot read, and still cleans the address', () => {
    expect(unpackComments('https://demo.example/#p=abc')).toEqual({ comments: [], url: 'https://demo.example/#p=abc' })
    expect(unpackComments('https://demo.example/#p=abc&notes=%%%')).toEqual({ comments: [], url: 'https://demo.example/#p=abc' })
    expect(unpackComments('https://demo.example/#notes=bm90IGpzb24')).toEqual({ comments: [], url: 'https://demo.example/#' })
  })

  it('drops what is not a comment, clamps positions and caps the count and the length', () => {
    const raw = [{ t: 'a', x: 5, y: -1, s: 'ok' }, { t: 'a', x: 0, y: 0, s: '   ' }, { t: 7, x: 0, y: 0, s: 'no target' }, 'nope', null]
    const link = `https://x.example/#notes=${btoa(JSON.stringify(raw)).replace(/=+$/, '')}`
    expect(unpackComments(link).comments).toEqual([{ t: 'a', x: 1, y: 0, s: 'ok' }])
    const many = Array.from({ length: MAX_LINK_COMMENTS + 20 }, (_, i) => ({ t: 'a', x: 0, y: 0, s: `n${i}` }))
    expect(unpackComments(packComments('https://x.example/', many)).comments).toHaveLength(MAX_LINK_COMMENTS)
    expect(unpackComments(packComments('https://x.example/', [{ t: 'a', x: 0, y: 0, s: 'z'.repeat(5000) }])).comments[0].s).toHaveLength(1000)
  })
})

describe('where a thing lives in the code', () => {
  it('turns what a dev server reports into a path from the project', () => {
    expect(tidyPath('http://localhost:5173/src/screens/Pay.tsx?t=1764132')).toBe('src/screens/Pay.tsx')
    expect(tidyPath('/Users/me/app/src/screens/Pay.tsx')).toBe('src/screens/Pay.tsx')
    expect(tidyPath('http://localhost:5173/@fs/Users/me/app/src/a/b.tsx')).toBe('src/a/b.tsx')
    expect(tidyPath('Pay.tsx')).toBe('Pay.tsx')
  })
  it('labels a chip with the file and line, or the component, or nothing', () => {
    expect(sourceLabel({ file: 'src/screens/Pay.tsx', line: 42, component: 'Pay' })).toBe('Pay.tsx:42')
    expect(sourceLabel({ file: 'src/screens/Pay.tsx' })).toBe('Pay.tsx')
    expect(sourceLabel({ component: 'Pay' })).toBe('Pay')
    expect(sourceLabel(undefined)).toBeUndefined()
  })
})
