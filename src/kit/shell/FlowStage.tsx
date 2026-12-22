/* FlowStage holds a flow's screens on the canvas, and useFlowPlayer moves between them.

     <FlowStage ref={stage} flow={flow} places={places} current={screen} ghost={player.ghost} map={mapOn}>
       {(s) => <MyScreen id={s.id} />}
     </FlowStage>

   One screen shows at a time; with `map` they all show on a grid with the links drawn between them.
   Two markers, both optional, both on your own elements:
     data-flow-body   the part of a screen that moves in a transition (its content, not its device frame).
                      Without it the whole screen moves.
     data-layer="id"  a piece of a screen: selectable, commentable, and what rises one after another.
     data-go="screen" a trigger: tapping it in the present view goes to that screen (player.tap).
   While a screen is the `ghost` (held over the next one as they trade places) only its body is drawn. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type Ref, type RefObject } from 'react'
import type { Clock } from '../core/clock'
import { FlowWires } from './FlowWires'
import type { PieceHand } from './pieces'
import { goesBack, mainPath, nextFrom, screenTransition, transitionLanes, transitionLength, type Flow, type FlowPlaces, type FlowScreen, type TransitionSpec } from './flow'

export function FlowStage({ ref, flow, places, current, ghost, map, hand, children }: {
  ref?: Ref<HTMLDivElement>
  flow: Flow
  places: FlowPlaces
  current: string
  /** a screen being left, held over the one arriving (from useFlowPlayer) */
  ghost?: string | null
  /** show every screen, laid out, with the links between them */
  map?: boolean
  /** dragging pieces on the canvas (usePieces' `hand`) */
  hand?: PieceHand
  children: (screen: FlowScreen, state: { current: boolean }) => ReactNode
}) {
  return (
    <div ref={ref} className="rk-stage" data-map={map || undefined} {...(map ? {} : hand)}>
      {flow.screens.map((s, i) => (
        <div key={s.id} className="rk-scr" data-s={s.id} data-current={s.id === current || undefined} data-flow-ghost={(!map && s.id === ghost) || undefined}
          style={{ gridColumn: (places[s.id]?.col ?? 0) + 1, gridRow: (places[s.id]?.row ?? 0) + 1 }}>
          <div className="rk-scr-label">{i + 1} · {s.name}{s.id === flow.start && <i>start</i>}</div>
          <div className="rk-scr-body" data-flow-screen={s.id}>{children(s, { current: s.id === current })}</div>
        </div>
      ))}
      {map && <FlowWires flow={flow} places={places} />}
    </div>
  )
}

export interface FlowPlayerOptions {
  flow: Flow
  places: FlowPlaces
  screen: string
  onScreen: (id: string) => void
  /** the FlowStage's element */
  stage: RefObject<HTMLElement | null>
  /** how a screen arrives (kind, duration, stagger, travel, easing): usually read from the tool's values */
  arrive: (to: string) => Omit<TransitionSpec, 'back'>
  /** a screen's pieces in the order they rise: their data-layer ids and names */
  pieces: (screen: string) => { id: string; label: string }[]
  /** with `preview` on, the current screen's arrival is held on this clock to scrub and play (a Motion tab) */
  clock?: Clock
  preview?: boolean
}

/** Everything that moves through a flow: the walkthrough, where "next" leads, and the current screen's arrival
    as lanes for a timeline. All of it read from the declaration. */
export function useFlowPlayer(o: FlowPlayerOptions) {
  const { flow, places, screen, stage, clock } = o
  const [walkGhost, setWalkGhost] = useState<string | null>(null)
  const pending = useRef<{ from: string; to: string; back: boolean } | null>(null)
  const trail = useRef<string[]>([])
  const seq = useRef(0)
  const latest = useRef(o)
  latest.current = o

  const path = useMemo(() => mainPath(flow, places), [flow, places])
  const came = flow.links.find((l) => l.to === screen && places[l.from]?.col < places[l.to]?.col)?.from ?? flow.links.find((l) => l.to === screen && l.from !== screen)?.from
  const spec = (to: string, from?: string | null): TransitionSpec => ({ ...latest.current.arrive(to), back: !!from && goesBack(places, from, to) })
  const elsFor = (to: string, from?: string | null) => {
    const body = (id: string) => { const f = stage.current?.querySelector<HTMLElement>(`[data-flow-screen="${CSS.escape(id)}"]`); return f?.querySelector<HTMLElement>('[data-flow-body]') ?? (f?.firstElementChild as HTMLElement | null) ?? f ?? null }
    return { to: body(to), from: from ? body(from) : null,
      pieces: latest.current.pieces(to).map((p) => stage.current?.querySelector<HTMLElement>(`[data-flow-screen="${CSS.escape(to)}"] [data-layer="${CSS.escape(p.id)}"]`)).filter((e): e is HTMLElement => !!e) }
  }

  /* the current screen's arrival, held on the clock */
  const now = spec(screen, null)
  const previewGhost = o.preview && (now.kind === 'push' || now.kind === 'fade') && came ? came : null
  const count = o.pieces(screen).length
  const total = transitionLength(now, count)
  const lanes = transitionLanes(now, o.pieces(screen), previewGhost ? flow.screens.find((s) => s.id === came)?.name : undefined, flow.screens.find((s) => s.id === screen)?.name)
  useEffect(() => {
    if (!o.preview || !clock) return
    const anims = screenTransition(now, elsFor(screen, previewGhost))
    clock.setState({ duration: total + 500 })
    const off = clock.onTick((t) => { const at = Math.min(t, total); for (const a of anims) a.currentTime = at })
    return () => { off(); anims.forEach((a) => a.cancel()) }
  }, [o.preview, clock, screen, previewGhost, now.kind, now.dur, now.stagger, now.dist, now.ease, total, count]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!clock) return; clock.pause(); if (o.preview) clock.seek(total) }, [o.preview, screen, clock]) // eslint-disable-line react-hooks/exhaustive-deps

  /* the walkthrough: follow a link, playing the transition the next screen asks for */
  const walk = (to: string, back = false) => {
    if (to === screen || !flow.screens.some((s) => s.id === to)) return
    if (back) trail.current.pop(); else trail.current.push(screen)
    const k = latest.current.arrive(to).kind
    pending.current = { from: screen, to, back }
    setWalkGhost(k === 'push' || k === 'fade' ? screen : null)
    latest.current.onScreen(to)
  }
  useLayoutEffect(() => {
    const go = pending.current
    if (!go || go.to !== screen) return
    pending.current = null
    // a page reached by a link opens at its top; going back finds it where it was left
    if (!go.back) for (const b of stage.current?.querySelectorAll(`[data-flow-screen="${CSS.escape(go.to)}"] .rk-page-in`) ?? []) b.scrollTop = 0
    const token = ++seq.current
    const anims = screenTransition(spec(go.to, go.from), elsFor(go.to, walkGhost ? go.from : null))
    anims.forEach((a) => a.play())
    Promise.allSettled(anims.map((a) => a.finished)).then(() => { anims.forEach((a) => a.cancel()); if (seq.current === token) setWalkGhost(null) })
  }, [screen]) // eslint-disable-line react-hooks/exhaustive-deps

  const next = nextFrom(flow, screen, places)
  const step = path.indexOf(screen)
  /** a tap in the present view: follow the trigger under it, or flash every trigger so the way on is plain */
  const tap = (e: { target: EventTarget | null }) => {
    const to = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-go]')?.dataset.go
    if (to && to !== 'none') return walk(to)
    const el = stage.current
    if (!el) return
    el.removeAttribute('data-flash')
    void el.offsetWidth // restart the animation
    el.setAttribute('data-flash', '')
    window.setTimeout(() => el.removeAttribute('data-flash'), 720)
  }
  return {
    tap,
    /** follow a link to a screen, with its transition */
    walk: (to: string) => walk(to),
    /** the screen we came from, if any */
    back: trail.current.length ? () => walk(trail.current[trail.current.length - 1], true) : undefined,
    next: next ? () => walk(next.to) : undefined,
    /** forget the trail (on entering the present view) */
    restart: () => { trail.current = [] },
    /** "2 / 4" on the happy path, or the screen's name off it */
    place: step >= 0 ? `${step + 1} / ${path.length}` : flow.screens.find((s) => s.id === screen)?.name ?? '',
    /** pass to FlowStage */
    ghost: walkGhost ?? previewGhost,
    /** the screen this one follows on the map */
    came,
    /** for MotionDock: drawn from the same numbers that animate */
    lanes, total,
  }
}
