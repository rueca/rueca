/* The few hooks a tool needs besides the shell itself: is this the client's view, and undo on the keyboard. */
import { useEffect, useMemo, useState } from 'react'
import { useHotkeys } from '../core/hotkeys'
import type { HistoryLike } from '../core/history'
import { bindItem, createItemParams, type AnyParams } from '../core/params'
import type { Schema } from '../core/schema'

const CLIENT = /[#?&]client\b/

/**
 * Is the present (client) view on? A link marked `&client` turns it on, and so does a phone. `forced`: a phone,
 * or a client link on a touch device, which gets no way into the designer's tool. A client link opened at a desk
 * (the designer checking what a client will see) keeps the way out.
 */
export function useClientMode({ narrow = '(max-width: 560px), (max-height: 500px) and (pointer: coarse)' }: { narrow?: string | false } = {}) {
  const [linked] = useState(() => typeof location !== 'undefined' && CLIENT.test(location.hash + location.search))
  const [asked, setAsked] = useState(linked)
  const [small, setSmall] = useState(() => !!narrow && typeof matchMedia !== 'undefined' && matchMedia(narrow).matches)
  useEffect(() => {
    if (!narrow) return
    const m = matchMedia(narrow)
    const on = () => setSmall(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [narrow])
  const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches
  return { client: asked || small, forced: small || (linked && coarse), setClient: setAsked }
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
