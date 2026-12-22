/* A control with its own value on a laptop, a tablet or a phone.

     size: p.number(84, { min: 36, max: 120, sizes: { phone: 55 } })

   The store keeps each size's value beside the main one, under `size@phone`. Null means it has none and follows the
   main value. They are ordinary keys, so undo, links, versions and notes carry them with nothing added.
   `atSize` gives the values as they are at one size, under their plain names: what the artifact gets. */

export type SizeId = 'laptop' | 'tablet' | 'phone'
export const SIZE_IDS: SizeId[] = ['laptop', 'tablet', 'phone']

/** An object's own fields, each of which may also be given per size: `{ size: 108, 'size@phone': 71 }`. */
export type PerSize<T> = T & { [K in keyof T & string as `${K}@${SizeId}`]?: T[K] | null }

export const sizedKey = (key: string, size: SizeId) => `${key}@${size}`
const SIZED = /^(.+)@(laptop|tablet|phone)$/

const plain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype

/** The values at one size: `size@phone` becomes `size` on a phone, and the others are dropped. Goes into plain objects
    (each piece's own changes). Anything with nothing to change is returned as it is, not copied. */
export function atSize<T>(values: T, size: SizeId): T {
  if (!plain(values)) return values
  let out: Record<string, unknown> | null = null
  for (const [k, v] of Object.entries(values)) {
    const m = SIZED.exec(k)
    if (m) {
      out ??= { ...values }
      delete out[k]
      if (m[2] === size && v !== null && v !== undefined) out[m[1]] = v
    } else {
      const inner = atSize(v, size)
      if (inner !== v) { out ??= { ...values }; if (out[k] === v) out[k] = inner }
    }
  }
  return (out ?? values) as T
}

/** Pieces as they were built, with what was changed on each laid over it. */
export function overBuilt(built: Record<string, Record<string, unknown>>, changes: unknown): Record<string, Record<string, unknown>> {
  const c = plain(changes) ? changes : {}
  return Object.fromEntries([...new Set([...Object.keys(built), ...Object.keys(c)])].map((id) => [id, { ...built[id], ...(plain(c[id]) ? c[id] : {}) }]))
}
