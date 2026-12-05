/* The artifact: a four-screen checkout. It knows nothing about the shell. It reads its look from CSS variables on
   .ck and its per-layer overrides from context, and marks every tunable piece with data-layer. */
import { createContext, useContext, type CSSProperties, type ReactNode } from 'react'
import { BatteryFull, Check, ChevronLeft, Signal, Wifi, X } from 'lucide-react'

export type LayerKind = 'text' | 'list' | 'card' | 'button' | 'badge'
export interface LayerDef { id: string; name: string; kind: LayerKind; card?: boolean; label?: string; go?: string }
export interface ScreenDef { id: string; name: string; url: string; layers: LayerDef[] }
/** what the tool may override on one layer */
export interface LayerProps { on?: boolean; card?: boolean; pad?: number; label?: string; h?: number; pill?: boolean; press?: number; /** where a button leads: a screen id, or 'none' */ go?: string }

export const SCREENS: ScreenDef[] = [
  { id: 'cart', name: 'Cart', url: 'loma.shop/bag', layers: [
    { id: 'cart.header', name: 'Header', kind: 'text' }, { id: 'cart.items', name: 'Items', kind: 'list' },
    { id: 'cart.summary', name: 'Summary', kind: 'card', card: true }, { id: 'cart.cta', name: 'Checkout button', kind: 'button', label: 'Checkout', go: 'address' },
  ] },
  { id: 'address', name: 'Address', url: 'loma.shop/delivery', layers: [
    { id: 'address.header', name: 'Header', kind: 'text' }, { id: 'address.form', name: 'Form', kind: 'card', card: true },
    { id: 'address.options', name: 'Delivery options', kind: 'list' }, { id: 'address.cta', name: 'Continue button', kind: 'button', label: 'Continue to payment', go: 'pay' },
  ] },
  { id: 'pay', name: 'Pay', url: 'loma.shop/pay', layers: [
    { id: 'pay.header', name: 'Header', kind: 'text' }, { id: 'pay.card', name: 'Card', kind: 'card' }, { id: 'pay.methods', name: 'Methods', kind: 'list' },
    { id: 'pay.total', name: 'Total', kind: 'text' }, { id: 'pay.cta', name: 'Pay button', kind: 'button', label: 'Pay $148.00', go: 'done' },
  ] },
  { id: 'done', name: 'Done', url: 'loma.shop/thanks', layers: [
    { id: 'done.badge', name: 'Badge', kind: 'badge' }, { id: 'done.receipt', name: 'Receipt', kind: 'card', card: true },
    { id: 'done.cta', name: 'Shop button', kind: 'button', label: 'Back to shop', go: 'cart' },
  ] },
  { id: 'declined', name: 'Declined', url: 'loma.shop/pay', layers: [
    { id: 'declined.badge', name: 'Badge', kind: 'badge' }, { id: 'declined.cta', name: 'Retry button', kind: 'button', label: 'Try another card', go: 'pay' },
  ] },
]
export const LAYERS: Record<string, LayerDef> = Object.fromEntries(SCREENS.flatMap((s) => s.layers.map((l) => [l.id, l])))
/** triggers that aren't layers: small things you tap that lead somewhere (a back arrow, one option in a list) */
export const HOTSPOTS: { id: string; from: string; to: string; label: string }[] = [
  { id: 'address.back', from: 'address', to: 'cart', label: 'Back' },
  { id: 'pay.back', from: 'pay', to: 'address', label: 'Back' },
  { id: 'pay.applepay', from: 'pay', to: 'declined', label: 'Apple Pay' },
]
export const screenOf = (layerId: string) => SCREENS.find((s) => layerId.startsWith(`${s.id}.`))

export const ProtoCtx = createContext<{ layers: Record<string, LayerProps>; sel: string | null }>({ layers: {}, sel: null })

function L({ id, className, style, children }: { id: string; className: string; style?: CSSProperties; children: ReactNode }) {
  const { layers, sel } = useContext(ProtoCtx)
  const o = layers[id] ?? {}
  return (
    <div className={`ck-l ${className}`} data-layer={id} data-card={(o.card ?? LAYERS[id].card) || undefined} data-off={o.on === false || undefined} data-sel={sel === id || undefined}
      style={{ ...style, ...(o.pad !== undefined ? { '--pad': `${o.pad}px` } as CSSProperties : null) }}>{children}</div>
  )
}
function Cta({ id }: { id: string }) {
  const { layers, sel } = useContext(ProtoCtx)
  const o = layers[id] ?? {}, base = LAYERS[id]
  return (
    <button className="ck-cta" data-layer={id} data-go={(o.go ?? base.go) === 'none' ? undefined : o.go ?? base.go} data-sel={sel === id || undefined}
      style={{ '--h': `${o.h ?? 52}px`, '--press': o.press ?? 0.97, ...(o.pill ? { '--cr': '999px' } : null) } as CSSProperties}>{o.label ?? base.label}</button>
  )
}
const Kv = ({ k, v, total }: { k: string; v: string; total?: boolean }) => <div className={total ? 'ck-kv ck-tot' : 'ck-kv'}><span>{k}</span><em>{v}</em></div>
const Item = ({ name, sub, price, c }: { name: string; sub: string; price: string; c: string }) => (
  <div className="ck-item"><i className="ck-pic" style={{ '--c': c } as CSSProperties} /><div><b>{name}</b><span className="ck-mu">{sub}</span></div><em>{price}</em></div>
)
const Opt = ({ on, name, sub, price, hot }: { on?: boolean; name: string; sub?: string; price?: string; hot?: string }) => (
  <div className={on ? 'ck-opt ck-on' : 'ck-opt'} data-hot={hot} data-go={hot && HOTSPOTS.find((h) => h.id === hot)?.to}><i /><div><b>{name}</b>{sub && <span className="ck-mu">{sub}</span>}</div>{price && <em>{price}</em>}</div>
)
const Back = ({ hot }: { hot: string }) => <span className="ck-back" data-hot={hot} data-go={HOTSPOTS.find((h) => h.id === hot)?.to} role="button" aria-label="Back"><ChevronLeft className="ck-i" /></span>
const Fld = ({ k, v }: { k: string; v: string }) => <div className="ck-fld"><span>{k}</span><b>{v}</b></div>

const BODY: Record<string, ReactNode> = {
  cart: <>
    <L id="cart.header" className="ck-hdr"><h1>Your bag</h1><span className="ck-mu">2 items</span></L>
    <L id="cart.items" className="ck-items"><Item name="Stoneware mug" sub="Oat · 350 ml" price="$38.00" c="#d8c6ae" /><Item name="Serving bowl" sub="Sage · Large" price="$96.00" c="#a9b6a2" /></L>
    <L id="cart.summary" className="ck-kvs"><Kv k="Subtotal" v="$134.00" /><Kv k="Shipping" v="$14.00" /><Kv k="Total" v="$148.00" total /></L>
    <div className="ck-grow" /><Cta id="cart.cta" />
  </>,
  address: <>
    <L id="address.header" className="ck-hdr"><Back hot="address.back" /><h1>Delivery</h1><span className="ck-mu">Step 1 of 2</span></L>
    <L id="address.form" className="ck-fields"><Fld k="Full name" v="Maya Okafor" /><Fld k="Street" v="14 Alder Lane" /><div className="ck-fld ck-two"><Fld k="City" v="Portland" /><Fld k="ZIP" v="97205" /></div></L>
    <L id="address.options" className="ck-opts"><Opt on name="Standard" sub="3–5 days" price="$14.00" /><Opt name="Express" sub="Tomorrow" price="$22.00" /></L>
    <div className="ck-grow" /><Cta id="address.cta" />
  </>,
  pay: <>
    <L id="pay.header" className="ck-hdr"><Back hot="pay.back" /><h1>Payment</h1><span className="ck-mu">Step 2 of 2</span></L>
    <L id="pay.card" className="ck-cardv"><div className="ck-rowx"><span>Loma Card</span><span>Debit</span></div><div className="ck-num">•••• •••• •••• 4242</div><div className="ck-rowx"><span>Maya Okafor</span><span>08 / 29</span></div></L>
    <L id="pay.methods" className="ck-opts"><Opt name="Apple Pay" hot="pay.applepay" /><Opt on name="Card ending 4242" /></L>
    <div className="ck-grow" />
    <L id="pay.total" className="ck-kvs"><div className="ck-kv ck-tot" style={{ border: 0, padding: 0 }}><span>Total</span><em>$148.00</em></div></L>
    <Cta id="pay.cta" />
  </>,
  done: <>
    <L id="done.badge" className="ck-okb"><span className="ck-ok"><Check className="ck-i" /></span><h1>Order placed</h1><span className="ck-mu">We’ve emailed your receipt.</span></L>
    <L id="done.receipt" className="ck-kvs"><Kv k="Order" v="#20418" /><Kv k="Arrives" v="Thu 3 Dec" /><Kv k="Total" v="$148.00" total /></L>
    <div className="ck-grow" /><Cta id="done.cta" />
  </>,
  declined: <>
    <L id="declined.badge" className="ck-okb ck-no"><span className="ck-ok"><X className="ck-i" /></span><h1>Payment declined</h1><span className="ck-mu">Apple Pay isn’t set up on this phone.</span></L>
    <div className="ck-grow" /><Cta id="declined.cta" />
  </>,
}

export function Device({ screen }: { screen: ScreenDef }) {
  return (
    <div className="ck-device" data-screen={screen.id}>
      <div className="ck-status"><span>9:41</span><i className="ck-isl" /><span className="ck-ic"><Signal className="ck-i" /><Wifi className="ck-i" /><BatteryFull className="ck-i" /></span></div>
      <div className="ck-bar"><u /><u /><u /><span>{screen.url}</span></div>
      <div className="ck-screen" data-flow-body>{BODY[screen.id]}</div>
    </div>
  )
}
