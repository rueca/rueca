/* Controls: a params store's schema drawn as sections of rows. The kit picks the control from the data:
     number with min and max → slider row        number without → scrub row
     select, every option a colour → swatches     select, up to 3 → segmented     more → menu     display 'tiles' → tiles
     (display 'segmented' forces segments; with four or more they take the whole row and the section title names them)
     boolean → switch     text → field     color → colour well     motion → a graph with its presets and sliders
   With a web page on the canvas, a row that has `sizes` shows and changes the value of the size on screen, and says which
   ("Phone"). At the size the page opens at it changes the main value, as every other row does at any size.
   Rows hidden by `when` don't render. A section shows its reset only when something in it is off its default. */
import { useContext, useEffect } from 'react'
import { useStore } from 'zustand'
import type { Clock } from '../core/clock'
import type { Motion } from '../core/motion'
import type { AnyParams } from '../core/params'
import { humanize, isValueDef, type Option, type ParamDef, type ValueDef } from '../core/schema'
import { SIZE_IDS, atSize, sizedKey } from '../core/sizes'
import { MotionRow } from './MotionRow'
import { ColorRow, Section, SegRow, SelectRow, SliderRow, SwatchRow, TextRow, TilesRow, ToggleRow, type Choice } from './rows'
import { SizeContext } from './tool'

const choices = (opts: Option[]): Choice[] => opts.map((o) => (typeof o === 'string' ? { value: o, label: humanize(o) } : { value: o.value, label: o.label ?? humanize(o.value), hint: o.hint, swatch: o.swatch, icon: o.icon }))

/** do these choices fit in a row beside the label and the name of a size? (a row is 243 px; letters are about 6.6) */
const roomy = (label: string, opts: Choice[]) => opts.every((o) => o.swatch) || (label.length + 6) * 6.6 + 28 + opts.length * (Math.max(...opts.map((o) => o.label.length)) * 6.6 + 16) <= 243

export interface ControlsProps {
  params: AnyParams
  /** which folders to draw, in order (default: every folder not placed in settings) */
  folders?: string[]
  /** extra values to set alongside a change, e.g. a preset that also moves a duration */
  also?: (key: string, value: unknown) => Record<string, unknown> | void
  /** false: no reset on the sections. For a store whose defaults mean nothing to the person (one item of a list,
      where "default" would blank it). */
  reset?: boolean
  /** a motion panel's clock: every change here plays the motion. Choosing something starts it again; a drag lets it
      run on, so you see it repeat while you tune */
  clock?: Clock
}

export function Controls({ params, folders, also, reset = true, clock }: ControlsProps) {
  const values = useStore(params, (s) => s.values) as Record<string, unknown>
  const defaults = useStore(params, (s) => s.defaults) as Record<string, unknown>
  const page = useContext(SizeContext), other = page && page.size !== page.usual ? page.size : null
  /** the entry a row changes: its own one for this size, when it has them */
  const entry = (key: string) => { const k = other && sizedKey(key, other); return k && k in params.defs ? k : key }
  const seen = page ? atSize(values, page.size) : values
  useEffect(() => {
    if (!import.meta.env?.DEV) return
    const sized = Object.keys(params.defs).find((k) => (params.defs[k] as { sizes?: unknown }).sizes)
    if (sized && !page) console.warn(`[rueca] "${sized}" has \`sizes\`, which need a web page: give the Shell a \`page\` (usePage).`)
    else if (sized && !page!.applied()) console.warn(`[rueca] "${sized}" has \`sizes\`, and the artifact isn't given them: pass it \`page.at(v)\`, not \`v\`.`)
  }, [params, page])
  const ids = folders ?? Object.keys(params.schema).filter((id) => params.schema[id].place !== 'settings')

  // after the new values have been drawn, so it plays them and not the last ones
  const show = (again: boolean) => { if (clock) requestAnimationFrame(() => { if (again || !clock.getState().playing) clock.replay() }) }

  const row = (name: string, def: ValueDef) => {
    const key = entry(name), sized = 'sizes' in def && !!def.sizes
    const label = def.label ?? humanize(name), step = (params.defs[key] as ValueDef).label ?? label
    const set = (v: unknown, commit: boolean) => { params.patch({ [key]: v, ...also?.(name, v) }, { commit, label: step }); show(commit) }
    const apart = sized && page && !other ? SIZE_IDS.filter((s) => s !== page.usual && (values[sizedKey(name, s)] ?? null) !== null) : []
    const hint = [def.hint, key !== name && (values[key] ?? null) === null && `Follows the ${page!.usual} until you change it here.`, apart.length > 0 && `The ${apart.join(' and the ')} ${apart.length > 1 ? 'have their' : 'has its'} own.`].filter(Boolean).join(' ') || undefined
    const base = { label, only: key !== name ? humanize(other!) : undefined, hint, changed: params.isChanged(key) }
    const v = values[key] ?? values[name]
    switch (def.type) {
      case 'number':
        return <SliderRow key={key} {...base} value={v as number} min={def.min} max={def.max} step={def.step ?? 1} unit={def.unit} fmt={def.fmt}
          onChange={(x) => set(x, false)} onCommit={() => params.commit(step)} onReset={() => set(defaults[key], true)} />
      case 'select': {
        const opts = choices(def.options)
        const pick = (x: string) => set(x, true)
        // one that changes per size says which, so it needs the room: a menu where the choices would leave none
        if (sized && page && (def.display === 'tiles' || (opts.length > 3 && !opts.every((o) => o.swatch)) || !roomy(label, opts))) return <SelectRow key={key} {...base} value={v as string} options={opts} onChange={pick} />
        if (def.display === 'tiles') return <TilesRow key={key} {...base} value={v as string} options={opts} onChange={pick} />
        if (def.display === 'swatches' || opts.every((o) => o.swatch)) return <SwatchRow key={key} {...base} value={v as string} options={opts} onChange={pick} />
        if (def.display === 'segmented' || (opts.length <= 3 && def.display !== 'dropdown')) return <SegRow key={key} {...base} bare={opts.length > 3} value={v as string} options={opts} onChange={pick} />
        return <SelectRow key={key} {...base} value={v as string} options={opts} onChange={pick} />
      }
      case 'boolean': return <ToggleRow key={key} {...base} value={!!v} onChange={(x) => set(x, true)} />
      case 'text': return <TextRow key={key} {...base} value={(v as string) ?? ''} placeholder={def.placeholder} onChange={(x) => set(x, false)} onCommit={() => params.commit(label)} />
      case 'color': return <ColorRow key={key} {...base} value={v as string} onChange={(x) => set(x, false)} onCommit={() => params.commit(label)} />
      case 'motion': return <MotionRow key={key} label={label} value={v as Motion} initial={defaults[key] as Motion} presets={def.presets} clock={clock}
          onChange={(m, final) => { if (!final || m !== v) set(m, false); if (final) { params.commit(label); if (m !== v) show(true) } }} />
      default:
        if (import.meta.env?.DEV && def.type !== 'data') console.warn(`[rueca] no row yet for a "${def.type}" param (${key})`)
        return null
    }
  }

  return (
    <>
      {ids.map((id) => {
        const f = params.schema[id]
        if (!f || (f.when && !f.when(seen))) return null
        const shown = Object.entries(f.params as Record<string, ParamDef>).filter((e): e is [string, ValueDef] => isValueDef(e[1]) && e[1].type !== 'data' && e[1].type !== 'page' && (!e[1].when || e[1].when(seen)))
        if (!shown.length) return null
        const keys = shown.map(([k]) => entry(k))   // what is in view: the other sizes keep theirs
        return (
          <Section key={id} title={f.label} changed={keys.some((k) => params.isChanged(k))} onReset={reset ? () => { params.reset(keys); show(true) } : undefined}>
            {shown.map(([k, d]) => row(k, d))}
          </Section>
        )
      })}
    </>
  )
}
