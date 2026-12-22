/* Comments in a link. A client has no account and no server, so what they wrote travels back to the designer in the
   address itself: `…#p=<values>&notes=<comments>`. Small, URL-safe, and nothing but what a comment needs. */
export interface LinkComment { /** what it is pinned to (a data-layer id) */ t: string; /** where on that thing, 0–1 */ x: number; y: number; /** the words */ s: string; /** the version it was written on, by name */ v?: string; /** the size the page was seen at, in px */ w?: number; h?: number }

const enc = (s: string) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const dec = (s: string) => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))))
const NOTES = /([#&])notes=([^&]*)/
const CLIENT = /([#&])client(?=&|$)/
const drop = (url: string, re: RegExp) => url.replace(re, (_all, c: string) => (c === '#' ? '#' : '')).replace('#&', '#')

export const MAX_LINK_COMMENTS = 50
const MAX_TEXT = 1000
const side = (n: unknown) => typeof n === 'number' && n >= 200 && n <= 4000

/** A link to `url`'s state that also carries the comments. It opens the tool, not the client view. */
export function packComments(url: string, comments: LinkComment[]): string {
  const base = drop(drop(url, NOTES), CLIENT)
  const list = comments.slice(0, MAX_LINK_COMMENTS).map((c) => ({ t: c.t, x: +c.x.toFixed(3), y: +c.y.toFixed(3), s: c.s.slice(0, MAX_TEXT), ...(c.v ? { v: c.v } : {}), ...(c.w && c.h ? { w: Math.round(c.w), h: Math.round(c.h) } : {}) }))
  return `${base}${base.endsWith('#') ? '' : base.includes('#') ? '&' : '#'}notes=${enc(JSON.stringify(list))}`
}

/** The comments a link carries (none if it carries none, or they don't parse), and the link without them. */
export function unpackComments(url: string): { comments: LinkComment[]; url: string } {
  const m = url.match(NOTES)
  if (!m) return { comments: [], url }
  let comments: LinkComment[] = []
  try {
    const list = JSON.parse(dec(m[2])) as unknown
    if (Array.isArray(list)) comments = list.slice(0, MAX_LINK_COMMENTS)
      .filter((c): c is LinkComment => !!c && typeof c.t === 'string' && !!c.t && c.t.length <= 200 && typeof c.s === 'string' && !!c.s.trim() && Number.isFinite(c.x) && Number.isFinite(c.y))
      .map((c) => ({ t: c.t, x: Math.min(1, Math.max(0, c.x)), y: Math.min(1, Math.max(0, c.y)), s: c.s.trim().slice(0, MAX_TEXT), ...(typeof c.v === 'string' && c.v && c.v.length <= 80 ? { v: c.v } : {}), ...(side(c.w) && side(c.h) ? { w: Math.round(c.w!), h: Math.round(c.h!) } : {}) }))
  } catch { /* not ours, or cut short in transit: carry on without them */ }
  return { comments, url: drop(url, NOTES) }
}
