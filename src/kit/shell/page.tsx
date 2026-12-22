/* A web page on the canvas, at the size of a laptop, a tablet or a phone.

     doc: folder('Document', { width: p.page(), … })            // in the schema
     const page = usePage(params, { client })
     <Shell page={page} …>
       <FlowStage …>{() => <PageFrame page={page}><Home {...page.at(v)} /></PageFrame>}</FlowStage>
     </Shell>

   The frame stands in for the browser window. The page scrolls in it, `position: fixed` holds to it, and the page's
   own styles answer it: `@container page (max-width: 640px)` where a site has `@media`, `cqw` and `cqh` where it has
   `vw` and `vh`. (`@media` and `vw` follow the real window, which isn't what is being shown.)

   The size is where someone is looking, not part of the design: undo, reset and the versions leave it alone; a link
   and a note carry it. A control can have its own value per size (`sizes`, core/sizes.ts): `page.at(v)` is the values
   as they are at the size on screen. On a client's own phone or tablet there is no frame: the page fills the screen, as it will
   when it is real. */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import type { AnyParams } from '../core/params'
import { useStore } from 'zustand'
import { useHotkeys } from '../core/hotkeys'
import type { PageDef } from '../core/schema'
import { SIZE_IDS, atSize, overBuilt, type SizeId } from '../core/sizes'
import { LAYOUT_EVENT, REFIT_EVENT, shellToast } from './Shell'
import { BREAKS, PAGE_SIZES, dragWidth, pageHeight, pageName, sizeAt, windowRule } from './page-size'
import { alike } from './pick-list'
import { NARROW, useMedia } from './tool'

/** is it, or something it sits in, held in place while the page scrolls (a fixed or sticky header)? */
const staysPut = (el: HTMLElement, box: HTMLElement) => { for (let e: HTMLElement | null = el; e && e !== box; e = e.parentElement) if (/fixed|sticky/.test(getComputedStyle(e).position)) return true; return false }

type Built = Record<string, Record<string, Record<string, unknown>>>
const resolve = (v: Record<string, unknown>, size: SizeId, built?: Built) =>
  atSize(built ? { ...v, ...Object.fromEntries(Object.entries(built).map(([k, b]) => [k, overBuilt(b, v[k])])) } : v, size)

export function usePage(params: AnyParams, { client }: { client: boolean }) {
  const key = useMemo(() => Object.keys(params.defs).find((k) => params.defs[k].type === 'page') ?? '', [params])
  const width = useStore(params, (s) => Number((s.values as Record<string, unknown>)[key]) || PAGE_SIZES[0].width)
  const touch = useMedia(`${NARROW}, (pointer: coarse)`)
  const fill = client && touch
  const breaks = useMemo(() => { const d = params.defs[key] as PageDef | undefined; return { phone: d?.phone ?? BREAKS.phone, tablet: d?.tablet ?? BREAKS.tablet } }, [params, key])
  /* whose layout is on screen: the frame's, or this device's own */
  const phone = useMedia(fill && `(max-width: ${breaks.phone}px)`), tablet = useMedia(fill && `(max-width: ${breaks.tablet}px)`)
  const size = fill ? (phone ? 'phone' : tablet ? 'tablet' : 'laptop') : sizeAt(width, breaks)
  const first = Number((params.getState().defaults as Record<string, unknown>)[key]) || PAGE_SIZES[0].width
  /** what the artifact was last given `at` a size: whether it is given them at all, and what its pieces start with */
  const given = useRef<{ built?: Built } | null>(null)
  /** the frames on the canvas, how far each screen's page is scrolled, and the last screen that was */
  const frames = useRef({ boxes: new Set<HTMLElement>(), tops: new Map<string, number>(), last: '' })
  /** the piece at the top of each frame before the width changed, to be put back there: `part` of it scrolled past,
      or `dy` below the top */
  const held = useRef<{ box: HTMLElement; el: HTMLElement; part: number; dy: number }[]>([])
  useEffect(() => { if (import.meta.env?.DEV && !key) console.warn('[rueca] usePage needs the page’s width in the schema: add `width: p.page()` to the folder that isn’t drawn') }, [key])

  const show = useCallback((w: number) => {
    if (!key) return
    held.current = [...frames.current.boxes].filter((b) => b.scrollTop > 0 && b.clientHeight).flatMap((box) => {
      const { top, height } = box.getBoundingClientRect()
      const el = [...box.querySelectorAll<HTMLElement>('[data-layer]')].find((x) => x.getClientRects().length && x.getBoundingClientRect().bottom > top + 1 && !staysPut(x, box))
      if (!el) return []
      const r = el.getBoundingClientRect()
      return [{ box, el, part: Math.max(0, (top - r.top) / r.height), dy: Math.max(0, (r.top - top) / (height / box.clientHeight)) }]
    })
    params.replace({ [key]: w }, { history: false })
  }, [params, key])
  useLayoutEffect(() => {
    for (const { box, el, part, dy } of held.current) {
      const b = box.getBoundingClientRect(), r = el.getBoundingClientRect(), z = b.height / box.clientHeight || 1
      if (box.isConnected && el.isConnected) box.scrollTop += (r.top - b.top + part * r.height) / z - dy
    }
    held.current = []
  }, [width])

  /* undoing something that was changed at another size shows nothing here, so say what it was */
  const was = useRef(params.values() as Record<string, unknown>)
  useEffect(() => params.onCommit((v, { kind, label }) => {
    const old = was.current, now = v as Record<string, unknown>
    was.current = now
    if (kind !== 'undo' && kind !== 'redo') return
    const same = (s: SizeId) => alike(resolve(old, s, given.current?.built), resolve(now, s, given.current?.built))
    if (!same(size) || SIZE_IDS.every(same)) return
    shellToast(`${kind === 'undo' ? 'Undid' : 'Redid'} ${label}`)
  }), [params, size])

  useHotkeys(Object.fromEntries(client ? [] : PAGE_SIZES.map((s, i) => [String(i + 1), { run: () => show(s.width), label: `${s.label} size`, group: 'View' }])), [client, show])

  return {
    /** the schema key that holds the width */
    key, width, height: pageHeight(width, breaks),
    /** a client on their own phone or tablet: the page takes the whole screen */
    fill,
    /** "Phone", or "612 px" */
    label: pageName(width),
    /** the name of the size it opens at, which goes without saying */
    usual: pageName(first),
    /** whose layout is on screen, and whose it opens with: that one's values are the main ones */
    size, usualSize: sizeAt(first, breaks),
    /** The values as they are at this size: give the artifact these, on the canvas and on the board. `built`: what each
        piece starts with, by the key that holds the changes to it: `page.at(v, { over: BUILT })` */
    at: <V extends object>(values: V, built?: Built): V => {
      given.current = { built }
      return resolve(values as Record<string, unknown>, size, built) as V
    },
    applied: () => !!given.current,
    show,
    reset: () => show(first),
    /** what is really on screen, for a note: the frame's size, or this device's */
    seen: (): { width: number; height: number } => {
      const box = fill ? [...frames.current.boxes].find((b) => b.clientHeight) : null
      return box ? { width: box.clientWidth, height: box.clientHeight } : { width, height: pageHeight(width, breaks) }
    },
    frames: frames.current,
  }
}
export type PageView = ReturnType<typeof usePage>

/** The window a page is drawn in. Drag its right edge to any width, double-click it to go back. */
export function PageFrame({ page, children }: { page: PageView; children: ReactNode }) {
  const outer = useRef<HTMLDivElement>(null), box = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; width: number; zoom: number } | null>(null)
  const { frames } = page
  const screen = () => box.current?.closest<HTMLElement>('[data-s]')?.dataset.s
  useLayoutEffect(() => {
    const b = box.current!, at = screen()
    frames.boxes.add(b)
    b.scrollTop = frames.tops.get(at ?? frames.last) ?? 0
    // the board opens on the screen that was showing, as far down as it was
    return () => { if (at !== undefined && b.clientHeight) frames.last = at; frames.boxes.delete(b) }
  }, [frames])
  useEffect(() => {
    const rule = import.meta.env?.DEV && box.current && windowRule(box.current)
    if (rule) console.warn(`[rueca] ${rule} follows the browser window, not the page’s frame. Write it as \`@container page (…)\`.`)
  }, [])
  const scrolled = () => {
    const b = box.current!, onBoard = !!b.closest('.rk-board')
    window.dispatchEvent(new Event(LAYOUT_EVENT))
    if (onBoard && !b.matches(':hover')) return   // following the one under the pointer
    const at = screen() ?? frames.last
    frames.tops.set(at, b.scrollTop)
    frames.last = at
    if (onBoard) for (const other of frames.boxes) if (other !== b && other.closest('.rk-board')) other.scrollTop = b.scrollTop
  }

  const grab = (e: PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    const el = outer.current!
    drag.current = { x: e.clientX, width: page.width, zoom: el.getBoundingClientRect().width / el.offsetWidth || 1 }
    // the canvas keeps its scale and the page its height until the edge is let go, so the edge stays under the pointer
    el.style.setProperty('--held', `${page.height}px`)
    el.dataset.resizing = ''
  }
  const move = (e: PointerEvent) => { const d = drag.current; if (d) page.show(dragWidth(d.width, e.clientX - d.x, d.zoom)) }
  const drop = () => {
    if (!drag.current) return
    drag.current = null
    delete outer.current?.dataset.resizing
    window.dispatchEvent(new Event(REFIT_EVENT))
  }
  const nudge = (e: KeyboardEvent) => {
    const by = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!by) return
    e.preventDefault(); e.stopPropagation()
    page.show(Math.min(1920, Math.max(320, page.width + by * (e.shiftKey ? 50 : 10))))
  }
  return (
    <div ref={outer} className="rk-page" style={page.fill ? undefined : { width: page.width, height: page.height }}>
      <div className="rk-page-w"><div ref={box} className="rk-page-in" onScroll={scrolled}>{children}</div></div>
      {!page.fill && <i className="rk-page-edge" role="separator" aria-orientation="vertical" aria-label="Page width" aria-valuenow={page.width} aria-valuemin={320} aria-valuemax={1920} tabIndex={0} title="Drag to any width"
        onPointerDown={grab} onPointerMove={move} onPointerUp={drop} onPointerCancel={drop} onLostPointerCapture={drop} onDoubleClick={page.reset} onKeyDown={nudge} />}
    </div>
  )
}
