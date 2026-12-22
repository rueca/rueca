/* The sizes a web page is looked at, and small helpers for the frame it is drawn in (page.tsx). No React. */
import type { SizeId } from '../core/sizes'

export interface PageSize { id: SizeId; label: string; width: number; height: number }
/** What the size menu offers. Any other width is reached by dragging the page's edge. */
export const PAGE_SIZES: PageSize[] = [
  { id: 'laptop', label: 'Laptop', width: 1280, height: 800 },
  { id: 'tablet', label: 'Tablet', width: 820, height: 1180 },
  { id: 'phone', label: 'Phone', width: 390, height: 844 },
]

/** The widest a phone's layout goes, and a tablet's: where the page's own breakpoints are. */
export interface Breaks { phone: number; tablet: number }
export const BREAKS: Breaks = { phone: 640, tablet: 1000 }

/** Whose layout a page has at a width. */
export const sizeAt = (width: number, breaks: Breaks = BREAKS): SizeId => (width <= breaks.phone ? 'phone' : width <= breaks.tablet ? 'tablet' : 'laptop')

/** The window's height at a width: a phone's or a tablet's when it has their layout, otherwise a laptop's. */
export const pageHeight = (width: number, breaks: Breaks = BREAKS) => PAGE_SIZES.find((s) => s.id === sizeAt(width, breaks))!.height

/** "Phone", or "612 px" for a width between the named ones. `near`: real devices differ by a little (a 412 px phone). */
export function pageName(width: number, near = 0): string {
  return PAGE_SIZES.find((s) => Math.abs(s.width - width) <= near)?.label ?? `${Math.round(width)} px`
}

/** The width a page's edge is dragged to: twice as far as the pointer went, since the page stays centred. It catches
    on the named sizes. */
export function dragWidth(from: number, moved: number, zoom: number, limits: [number, number] = [320, 1920]): number {
  const w = Math.min(limits[1], Math.max(limits[0], Math.round(from + (2 * moved) / (zoom || 1))))
  return PAGE_SIZES.find((s) => Math.abs(s.width - w) <= 8)?.width ?? w
}

const smooth = (): ScrollBehavior => (typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth')

/** Scroll a page to a piece that is out of sight in its frame. Does nothing for one already in view, or not in a page. */
export function revealPiece(root: ParentNode | null | undefined, id: string | null | undefined): void {
  if (!root || !id) return
  const el = [...root.querySelectorAll<HTMLElement>(`.rk-page-in [data-layer="${CSS.escape(id)}"]`)].find((x) => x.getClientRects().length)
  const box = el?.closest<HTMLElement>('.rk-page-in')
  if (!el || !box) return
  const b = box.getBoundingClientRect(), r = el.getBoundingClientRect(), z = b.height / box.clientHeight || 1
  if (r.bottom > b.top + 24 * z && r.top < b.bottom - 24 * z) return
  box.scrollTo({ top: box.scrollTop + (r.top - b.top - Math.max(0, b.height - r.height) / 2) / z, behavior: smooth() })
}

/** A rule in the page's styles that answers the browser window and not the page's frame, so it does nothing here. */
export function windowRule(box: Element): string | null {
  for (const sheet of document.styleSheets) {
    let rules: CSSRuleList
    try { rules = sheet.cssRules } catch { continue }   // another origin's stylesheet
    for (const r of rules) {
      if (!(r instanceof CSSMediaRule) || !/width/.test(r.conditionText)) continue
      for (const q of r.cssRules) {
        if (!(q instanceof CSSStyleRule) || q.selectorText.includes('.rk')) continue
        try { if (box.querySelector(q.selectorText)) return `@media ${r.conditionText} { ${q.selectorText} }` } catch { /* a selector this browser can't query */ }
      }
    }
  }
  return null
}
