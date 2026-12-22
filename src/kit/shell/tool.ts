/* The few hooks a tool needs besides the shell itself: is this the client's view, and undo on the keyboard. */
import { createContext, useEffect, useMemo, useState } from 'react'
import { useHotkeys } from '../core/hotkeys'
import type { HistoryLike } from '../core/history'
import { bindItem, createItemParams, type AnyParams } from '../core/params'
import type { Schema } from '../core/schema'
import type { SizeId } from '../core/sizes'

const CLIENT = /[#?&]client(?=[&=]|$)/
/** a hash the kit wrote: a share link, or comments coming back. Anything else is an anchor inside the prototype */
const OURS = /[#&](?:p|notes)=/

/** a screen too small for the tool: a phone, either way up */
export const NARROW = '(max-width: 560px), (max-height: 500px) and (pointer: coarse)'

/** The size a web page is seen at, for the rows: one with `sizes` changes that size's value. `usual`: the size the page
    opens at, whose value is the main one. The Shell provides it from its `page`. */
export const SizeContext = createContext<{ size: SizeId; usual: SizeId; applied: () => boolean } | null>(null)

/** Does a media query match, now and as it changes? */
export function useMedia(query: string | false): boolean {
  const [on, setOn] = useState(() => !!query && typeof matchMedia !== 'undefined' && matchMedia(query).matches)
  useEffect(() => {
    if (!query) return setOn(false)
    const m = matchMedia(query), see = () => setOn(m.matches)
    see()
    m.addEventListener('change', see)
    return () => m.removeEventListener('change', see)
  }, [query])
  return on
}

/** Was this page opened from a link marked `&client`? */
export const isClientLink = () => typeof location !== 'undefined' && CLIENT.test(location.hash + location.search)

/**
 * Is the present (client) view on? A link marked `&client` turns it on, and so does a phone. `forced`: opened that
 * way, there is no way from it into the designer's tool. The designer sees what a client will with ▶, which keeps the
 * way out. Give `forced` to the Shell as `locked`.
 */
export function useClientMode({ narrow = NARROW }: { narrow?: string | false } = {}) {
  const [linked, setLinked] = useState(isClientLink)
  const [asked, setAsked] = useState(linked)
  const small = useMedia(narrow)
  /* another link pasted into this tab changes the view with it. A link inside the prototype (`href="#order"`) doesn't:
     the client's address is put back, or a reload would open the tool. A hash route (`#/…`) is a page: leave it alone */
  useEffect(() => {
    let mine = location.hash
    const on = () => {
      if (OURS.test(location.hash)) { const c = isClientLink(); mine = location.hash; setLinked(c); if (c || linked) setAsked(c) }
      else if (linked && !location.hash.startsWith('#/')) history.replaceState(history.state, '', mine || location.pathname + location.search)
    }
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [linked])
  return { client: asked || small, forced: small || linked, setClient: setAsked }
}

/** The share link, marked to open in the client view. */
export function clientLink(params: AnyParams) {
  const u = params.shareURL()
  return CLIENT.test(u) ? u : `${u}&client`
}

/** ⌘Z and ⇧⌘Z for a params store, a doc store or a joined history. */
export function useHistoryHotkeys(history: HistoryLike) {
  useHotkeys({
    'mod+z': { run: () => { history.undo() }, label: 'Undo', group: 'Edit' },
    'shift+mod+z,mod+y': { run: () => { history.redo() }, label: 'Redo', group: 'Edit' },
  }, [history], { priority: 1 })
}

/**
 * Rows for ONE item of a collection kept in a params store (the selected layer, a list entry): a small store whose
 * defaults are that item's own, bound to its entry in `owner.values()[key]` (a `p.data<Record<id, values>>({})`).
 * Only what differs from the item's defaults is stored, drags are one undo step on the owner, and undo there shows
 * here. Give the result to <Controls>.
 *
 *   const item = useItemParams(params, 'layers', selected, (id) => layerSchema(id))
 *   {item && <Controls params={item} />}
 */
export function useItemParams(owner: AnyParams, key: string, id: string | null, schemaFor: (id: string) => Schema, label?: (id: string) => string): AnyParams | null {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const item = useMemo(() => (id ? createItemParams(schemaFor(id), id) : null), [id])
  useEffect(() => {
    if (!item || !id) return
    return bindItem(item, {
      read: () => ({ ...(owner.values()[key] as Record<string, Record<string, unknown>>)?.[id] }),
      write: () => {
        const { [id]: _old, ...rest } = (owner.values()[key] ?? {}) as Record<string, unknown>
        const mine = item.toJSON({ changedOnly: true }) as Record<string, unknown>
        owner.setValue(key, Object.keys(mine).length ? { ...rest, [id]: mine } : rest, { commit: false })
      },
      commit: (what) => owner.commit(what ? `${label?.(id) ?? id}: ${what}` : undefined),
      subscribe: (fn) => owner.subscribe(fn),
    })
  }, [item, id, owner, key]) // eslint-disable-line react-hooks/exhaustive-deps
  return item
}
