/* Controls: a params store's schema drawn as sections of rows. The kit picks the control from the data:
     number with min and max → slider row        number without → scrub row
     select, every option a colour → swatches     select, up to 3 → segmented     more → menu     display 'tiles' → tiles
     (display 'segmented' forces segments; with four or more they take the whole row and the section title names them)
     boolean → switch     text → field     color → colour well     motion → a graph with its presets and sliders
   Rows hidden by `when` don't render. A section shows its reset only when something in it is off its default. */
import { useStore } from 'zustand'
import type { Clock } from '../core/clock'
import type { Motion } from '../core/motion'
import type { AnyParams } from '../core/params'
import { humanize, isValueDef, type Option, type ParamDef, type ValueDef } from '../core/schema'
import { MotionRow } from './MotionRow'
import { ColorRow, Section, SegRow, SelectRow, SliderRow, SwatchRow, TextRow, TilesRow, ToggleRow, type Choice } from './rows'

const choices = (opts: Option[]): Choice[] => opts.map((o) => (typeof o === 'string' ? { value: o, label: humanize(o) } : { value: o.value, label: o.label ?? humanize(o.value), hint: o.hint, swatch: o.swatch, icon: o.icon }))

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
  const ids = folders ?? Object.keys(params.schema).filter((id) => params.schema[id].place !== 'settings')

  // after the new values have been drawn, so it plays them and not the last ones
  const show = (again: boolean) => { if (clock) requestAnimationFrame(() => { if (again || !clock.getState().playing) clock.replay() }) }

  const row = (key: string, def: ValueDef) => {
    const label = def.label ?? humanize(key)
    const set = (v: unknown, commit: boolean) => { params.patch({ [key]: v, ...also?.(key, v) }, { commit, label }); show(commit) }
    const base = { label, hint: def.hint, changed: params.isChanged(key) }
    const v = values[key]
    switch (def.type) {
      case 'number':
        return <SliderRow key={key} {...base} value={v as number} min={def.min} max={def.max} step={def.step ?? 1} unit={def.unit} fmt={def.fmt}
          onChange={(x) => set(x, false)} onCommit={() => params.commit(label)} onReset={() => set(defaults[key], true)} />
      case 'select': {
        const opts = choices(def.options)
        const pick = (x: string) => set(x, true)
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
        if (!f || (f.when && !f.when(values))) return null
        const shown = Object.entries(f.params as Record<string, ParamDef>).filter((e): e is [string, ValueDef] => isValueDef(e[1]) && e[1].type !== 'data' && e[1].type !== 'page' && (!e[1].when || e[1].when(values)))
        if (!shown.length) return null
        const keys = shown.map(([k]) => k)
        return (
          <Section key={id} title={f.label} changed={keys.some((k) => params.isChanged(k))} onReset={reset ? () => { params.reset(keys); show(true) } : undefined}>
            {shown.map(([k, d]) => row(k, d))}
          </Section>
        )
      })}
    </>
  )
}
