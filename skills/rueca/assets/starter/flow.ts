/* The flow, declared once: each screen, its pieces in the order they appear, and where its buttons lead.
   The tool reads this for the screen list, the map, the walkthrough and the timeline. The screens read it for
   their labels and links. Nothing about the flow is written anywhere else.

   List the screens in the order of the main path. Side screens (an error, a detour) go after it: when a screen
   has two links, the one to the earlier-listed screen ahead is "next" and the other is a branch. */
import { createContext } from 'react'

export interface Piece { id: string; name: string; label?: string; go?: string }
export interface ScreenDef { id: string; name: string; pieces: Piece[] }

export const SCREENS: ScreenDef[] = [
  { id: 'welcome', name: 'Welcome', pieces: [
    { id: 'welcome.hero', name: 'Hero' }, { id: 'welcome.cta', name: 'Start button', label: 'Get started', go: 'plan' },
  ] },
  { id: 'plan', name: 'Plan', pieces: [
    { id: 'plan.title', name: 'Title' }, { id: 'plan.options', name: 'Options' }, { id: 'plan.cta', name: 'Continue button', label: 'Continue', go: 'done' },
  ] },
  { id: 'done', name: 'Done', pieces: [
    { id: 'done.message', name: 'Message' }, { id: 'done.cta', name: 'Restart button', label: 'Start over', go: 'welcome' },
  ] },
]
export const PIECES: Record<string, Piece> = Object.fromEntries(SCREENS.flatMap((s) => s.pieces.map((p) => [p.id, p])))
export const screenOf = (pieceId: string) => SCREENS.find((s) => pieceId.startsWith(`${s.id}.`))

/** What the tool may change on one piece. The tool keeps these; the screens only read them. */
export type Overrides = Record<string, { hidden?: boolean; label?: string; go?: string }>
export const Tuned = createContext<Overrides>({})
