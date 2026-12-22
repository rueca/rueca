/* The links of a flow, drawn over its map. */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { LAYOUT_EVENT } from './Shell'
import type { Flow, FlowPlaces } from './flow'

interface Wire { key: string; d: string; head: string; label?: string; lx: number; ly: number; back: boolean; dot: [number, number] }

/**
 * The links, drawn over the map. Put it inside the element that holds the screens (position: relative); each screen's
 * frame carries data-flow-screen="id". It measures the real trigger inside each screen, so a wire leaves from the
 * button it belongs to and follows it when the layout changes.
 */
export function FlowWires({ flow, places }: { flow: Flow; places: FlowPlaces }) {
  const ref = useRef<SVGSVGElement>(null)
  const [wires, setWires] = useState<Wire[]>([])
  const [z, setZ] = useState(1)

  const measure = useCallback(() => {
    const host = ref.current?.parentElement
    if (!host || !host.offsetWidth) return
    const hb = host.getBoundingClientRect()
    const scale = hb.width / host.offsetWidth || 1
    const box = (el: Element) => { const r = el.getBoundingClientRect(); return { l: (r.left - hb.left) / scale, t: (r.top - hb.top) / scale, r: (r.right - hb.left) / scale, b: (r.bottom - hb.top) / scale } }
    // a point along a cubic curve, to hang a label on
    const on = (t: number, p0: number, p1: number, p2: number, p3: number) => (1 - t) ** 3 * p0 + 3 * (1 - t) ** 2 * t * p1 + 3 * (1 - t) * t ** 2 * p2 + t ** 3 * p3
    const hs = 7 / scale, hw = 4.5 / scale // arrowhead, the same size on screen at any zoom
    const next: Wire[] = []
    const into: Record<string, number> = {}
    flow.links.forEach((link, i) => {
      const a = host.querySelector(`[data-flow-screen="${CSS.escape(link.from)}"]`), b = host.querySelector(`[data-flow-screen="${CSS.escape(link.to)}"]`)
      if (!a || !b || a === b) return
      const S = box(a), T = box(b)
      const hot = a.querySelector<HTMLElement>(`[data-hot="${CSS.escape(link.on)}"],[data-layer="${CSS.escape(link.on)}"]`)
      const H = hot && hot.offsetParent ? box(hot) : S
      const hy = Math.min(S.b - 12, Math.max(S.t + 12, (H.t + H.b) / 2))
      const nth = (into[link.to] = (into[link.to] ?? 0) + 1) - 1
      const pa = places[link.from], pb = places[link.to]
      const key = `${link.from}:${link.on}:${i}`
      if (pb && pa && pb.col > pa.col) {
        // forward: out of the trigger's side, into the next screen's left edge
        const same = pb.row === pa.row, lt = same ? 0.5 : 0.74
        const x1 = S.r, y1 = hy, x2 = T.l, y2 = T.t + (T.b - T.t) * (same ? 0.5 : 0.3) + nth * 28, k = Math.max(32, (x2 - x1) * 0.5)
        next.push({ key, back: false, label: link.label, d: `M${x1} ${y1}C${x1 + k} ${y1} ${x2 - k} ${y2} ${x2} ${y2}`, head: `M${x2 - hs} ${y2 - hw}L${x2} ${y2}L${x2 - hs} ${y2 + hw}`, lx: on(lt, x1, x1 + k, x2 - k, x2), ly: on(lt, y1, y1, y2, y2), dot: [x1, y1] })
      } else if (pb && pa && pb.col === pa.col - 1) {
        // one step back: out of the trigger's left side, into the previous screen's right edge
        const same = pb.row === pa.row, lt = same ? 0.5 : 0.26
        const x1 = S.l, y1 = hy, x2 = T.r, y2 = same ? Math.min(T.b - 12, Math.max(T.t + 12, hy + 26)) : T.t + (T.b - T.t) * 0.82, k = Math.max(32, (x1 - x2) * 0.5)
        next.push({ key, back: true, label: link.label, d: `M${x1} ${y1}C${x1 - k} ${y1} ${x2 + k} ${y2} ${x2} ${y2}`, head: `M${x2 + hs} ${y2 - hw}L${x2} ${y2}L${x2 + hs} ${y2 + hw}`, lx: on(lt, x1, x1 - k, x2 + k, x2), ly: on(lt, y1, y1, y2, y2) + (same ? 14 / scale : 0), dot: [x1, y1] })
      } else {
        // further back, or a loop: down, along underneath, and up into the target
        const x1 = (H.l + H.r) / 2, x2 = (T.l + T.r) / 2 + nth * 24, y = Math.max(S.b, T.b) + 44 + nth * 14, r = 14, dir = x2 < x1 ? -1 : 1
        next.push({ key, back: true, label: link.label, lx: (x1 + x2) / 2, ly: y,
          d: `M${x1} ${S.b}V${y - r}Q${x1} ${y} ${x1 + r * dir} ${y}H${x2 - r * dir}Q${x2} ${y} ${x2} ${y - r}V${T.b}`,
          head: `M${x2 - hw} ${T.b + hs}L${x2} ${T.b}L${x2 + hw} ${T.b + hs}`, dot: [x1, S.b] })
      }
    })
    setZ(scale)
    setWires((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next))
  }, [flow, places])

  useLayoutEffect(measure)
  useEffect(() => {
    const host = ref.current?.parentElement
    const ro = host ? new ResizeObserver(measure) : null
    if (host) ro!.observe(host)
    window.addEventListener(LAYOUT_EVENT, measure)
    return () => { ro?.disconnect(); window.removeEventListener(LAYOUT_EVENT, measure) }
  }, [measure])

  const px = (n: number) => n / z // a size that stays the same on screen whatever the zoom
  return (
    <svg ref={ref} className="rk-wires" aria-hidden>
      {wires.map((w) => (
        <g key={w.key} className={w.back ? 'rk-wire rk-back' : 'rk-wire'}>
          <path d={w.d} strokeWidth={px(1.5)} strokeDasharray={w.back ? `${px(4)} ${px(4)}` : undefined} />
          <path d={w.head} strokeWidth={px(1.5)} />
          <circle cx={w.dot[0]} cy={w.dot[1]} r={px(3)} />
          {w.label && <text x={w.lx} y={w.ly} fontSize={px(10.5)} strokeWidth={px(5)} dy={px(3.5)}>{w.label}</text>}
        </g>
      ))}
    </svg>
  )
}
