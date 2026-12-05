/* Controls: a params store's schema drawn as sections of rows. The kit picks the control from the data:
     number with min and max → slider row        number without → scrub row
     select, every option a colour → swatches     display 'tiles' → tiles
     select, up to 3 short options → segments beside the name
     select, up to 5 that fit across the panel → segments across the row, the name above
     anything longer → menu          (display 'segmented' / 'dropdown' forces either)
     boolean → switch     text → field     color → colour well
   Rows hidden by `when` don't render. A section shows its Reset only when something in it is off its default. */
import { useStore } from 'zustand'
import type { AnyParams } from '../core/params'
import { humanize, isValueDef, type Option, type ParamDef, type SelectDef, type ValueDef } from '../core/schema'
import { ColorRow, Section, SegRow, SelectRow, SliderRow, SwatchRow, TextRow, TilesRow, ToggleRow, segWidth, type Choice } from './rows'

const choices = (opts: Option[]): Choice[] => opts.map((o) => (typeof o === 'string' ? { value: o, label: humanize(o) } : { value: o.value, label: o.label ?? humanize(o.value), hint: o.hint, swatch: o.swatch, icon: o.icon }))

/** How a select is drawn, from what fits: the right column's rows are 244px wide, and every choice in a track is as
    wide as the longest. 'beside': a track next to the name. 'across': the whole row, the name above. */
export function choiceKind(labels: string[], name: string, display?: SelectDef['display']): 'beside' | 'across' | 'menu' {
  if (display === 'dropdown') return 'menu'
  const n = labels.length, longest = Math.max(...labels.map((l) => l.length))
  const beside = n <= 3 && n * segWidth(labels) + 4 <= 221 - name.length * 6.4
  if (beside) return 'beside'
  if (display === 'segmented') return 'across'
  return n <= 5 && longest * 6.4 + 12 <= 240 / n ? 'across' : 'menu'
}
const flat = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')

export interface ControlsProps {
  params: AnyParams
  /** which folders to draw, in order (default: every folder not placed in settings) */
  folders?: string[]
  /** extra values to set alongside a change, e.g. a preset that also moves a duration */
  also?: (key: string, value: unknown) => Record<string, unknown> | void
  /** false: no Reset on the sections. For a store whose defaults mean nothing to the person (one item of a list,
      where "default" would blank it). */
  reset?: boolean
}

export function Controls({ params, folders, also, reset = true }: ControlsProps) {
  const values = useStore(params, (s) => s.values) as Record<string, unknown>
  const defaults = useStore(params, (s) => s.defaults) as Record<string, unknown>
  const ids = folders ?? Object.keys(params.schema).filter((id) => params.schema[id].place !== 'settings')

  /* `named`: the section's title already says what this row is (same words, or it's the only row) */
  const row = (key: string, def: ValueDef, named: boolean) => {
    const label = def.label ?? humanize(key)
    const set = (v: unknown, commit: boolean) => { params.patch({ [key]: v, ...also?.(key, v) }, { commit, label }) }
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
        const kind = choiceKind(opts.map((o) => o.label), label, def.display)
        if (kind !== 'menu') return <SegRow key={key} {...base} wide={kind === 'across'} bare={kind === 'across' && named} value={v as string} options={opts} onChange={pick} />
        return <SelectRow key={key} {...base} value={v as string} options={opts} onChange={pick} />
      }
      case 'boolean': return <ToggleRow key={key} {...base} value={!!v} onChange={(x) => set(x, true)} />
      case 'text': return <TextRow key={key} {...base} value={(v as string) ?? ''} placeholder={def.placeholder} onChange={(x) => set(x, false)} onCommit={() => params.commit(label)} />
      case 'color': return <ColorRow key={key} {...base} value={v as string} onChange={(x) => set(x, false)} onCommit={() => params.commit(label)} />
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
        const shown = Object.entries(f.params as Record<string, ParamDef>).filter((e): e is [string, ValueDef] => isValueDef(e[1]) && e[1].type !== 'data' && (!e[1].when || e[1].when(values)))
        if (!shown.length) return null
        const keys = shown.map(([k]) => k)
        return (
          <Section key={id} title={f.label} changed={keys.some((k) => params.isChanged(k))} onReset={reset ? () => params.reset(keys) : undefined}>
            {shown.map(([k, d]) => row(k, d, shown.length === 1 || flat(d.label ?? humanize(k)) === flat(f.label)))}
          </Section>
        )
      })}
    </>
  )
}
