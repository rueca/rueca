/* The artifact: the screens being designed. REPLACE THIS FILE (and screens.css) with the real ones.
   It knows nothing about the tool. Four markers connect them:
     - its look comes from CSS variables set on the wrapper (--accent, --radius, --gap …), one per control
     - every piece someone might select, tune or comment on carries data-layer="screen.piece"
     - everything that leads somewhere carries data-go="screen" (on the same element as its data-layer)
     - the part of a screen that moves in a transition carries data-flow-body
   Pieces can nest: a click picks the innermost one. */
import { useContext, type ReactNode } from 'react'
import { PIECES, Tuned } from './flow'
import './screens.css'

function Part({ id, className, children }: { id: string; className?: string; children: ReactNode }) {
  if (useContext(Tuned)[id]?.hidden) return null
  return <div className={className} data-layer={id}>{children}</div>
}
function Cta({ id }: { id: string }) {
  const o = useContext(Tuned)[id] ?? {}, go = o.go ?? PIECES[id].go
  if (o.hidden) return null
  return <button className="app-cta" data-layer={id} data-go={go === 'none' ? undefined : go}>{o.label ?? PIECES[id].label}</button>
}

export function Screen({ id }: { id: string }) {
  return (
    <div className="app-frame">
      <div className="app-screen" data-flow-body>
        {id === 'welcome' && <>
          <Part id="welcome.hero" className="app-hero"><div className="app-mark" /><h1>Plant care, on schedule</h1><p>Reminders that follow the season and the light in your room.</p></Part>
          <div className="app-grow" /><Cta id="welcome.cta" />
        </>}
        {id === 'plan' && <>
          <Part id="plan.title"><h1>How many plants?</h1><p>You can change this later.</p></Part>
          <Part id="plan.options" className="app-options">
            <div className="app-option" data-on><b>A few</b><span>Up to 5 plants</span></div>
            <div className="app-option"><b>A jungle</b><span>As many as you like</span></div>
          </Part>
          <div className="app-grow" /><Cta id="plan.cta" />
        </>}
        {id === 'done' && <>
          <Part id="done.message" className="app-hero"><div className="app-mark" data-ok /><h1>You’re set</h1><p>We’ll remind you when the first one is thirsty.</p></Part>
          <div className="app-grow" /><Cta id="done.cta" />
        </>}
      </div>
    </div>
  )
}
