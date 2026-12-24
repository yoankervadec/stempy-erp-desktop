import type { Language } from '../../api/types'

/**
 * DRAFT. Sample data and stand-in arithmetic for the POS layout draft, so the
 * screens can be tried without the server. None of this survives: the real cart
 * lives on the server, which prices it, taxes it and totals it (API_GUIDE 13l).
 * Amounts here are cents.
 */

/** A text of the draft in both languages: [English, French]. */
export type Bi = readonly [string, string]
export const pick = (text: Bi, language: Language): string => text[language === 'en' ? 0 : 1]

/** How the goods leave: now is cash and carry, the two others make a customer order. */
export type Mode = 'now' | 'pickup' | 'delivery'

export interface Site {
  id: string
  name: string
  /** One of this store's own locations: what a cash and carry line may leave from. */
  here?: boolean
  /** Days for a transfer to this store. */
  days: number
}

export const SITES: Site[] = [
  { id: 'MTL', name: 'Montréal - Plancher', here: true, days: 0 },
  { id: 'MTL-DISPLAY', name: 'Montréal - Démonstrateur', here: true, days: 0 },
  { id: 'LAV', name: 'Laval', days: 2 },
  { id: 'QUE', name: 'Québec', days: 4 },
  { id: 'DC', name: 'Entrepôt central', days: 3 }
]
export const STORES = SITES.filter((s) => ['MTL', 'LAV', 'QUE'].includes(s.id))
export const siteOf = (id: string): Site => SITES.find((s) => s.id === id) ?? SITES[0]

export type Category = 'dining' | 'living' | 'bedroom' | 'lighting' | 'care'

export const CATEGORIES: { key: Category; name: Bi }[] = [
  { key: 'dining', name: ['Dining', 'Salle à manger'] },
  { key: 'living', name: ['Living room', 'Salon'] },
  { key: 'bedroom', name: ['Bedroom', 'Chambre'] },
  { key: 'lighting', name: ['Lighting', 'Éclairage'] },
  { key: 'care', name: ['Care', 'Entretien'] }
]

/** A supply on its way: what arrives, where, and how much of it is already promised. */
export interface Batch {
  no: string
  site: string
  date: string
  qty: number
  reserved: number
}

export interface Product {
  no: string
  category: Category
  /** What arrives next, soonest first. */
  batches: Batch[]
  barcode: string
  name: Bi
  price: number
  /** Per unit, when the store can assemble it. */
  assembly?: number
  stock: Record<string, number>
}

export const PRODUCTS: Product[] = [
  {
    no: 'PR1001',
    category: 'dining',
    batches: [{ no: 'PO000231', site: 'DC', date: '2027-01-14', qty: 20, reserved: 6 }],
    barcode: '620001',
    name: ['Harvest table, solid maple 72"', 'Table de ferme, érable massif 72 po'],
    price: 129900,
    assembly: 7500,
    stock: { MTL: 1, 'MTL-DISPLAY': 1, LAV: 2, QUE: 0, DC: 14 }
  },
  {
    no: 'PR1002',
    category: 'dining',
    batches: [
      { no: 'PO000231', site: 'DC', date: '2027-01-14', qty: 60, reserved: 12 },
      { no: 'PO000240', site: 'DC', date: '2027-02-20', qty: 60, reserved: 0 }
    ],
    barcode: '620002',
    name: ['Dining chair, oak', 'Chaise de salle à manger, chêne'],
    price: 18900,
    assembly: 1500,
    stock: { MTL: 6, 'MTL-DISPLAY': 2, LAV: 12, QUE: 4, DC: 80 }
  },
  {
    no: 'PR1003',
    category: 'living',
    batches: [{ no: 'PO000236', site: 'DC', date: '2027-01-28', qty: 8, reserved: 8 }],
    barcode: '620003',
    name: ['Three-seat sofa, charcoal', 'Canapé trois places, anthracite'],
    price: 164900,
    stock: { MTL: 0, 'MTL-DISPLAY': 1, LAV: 1, QUE: 2, DC: 5 }
  },
  {
    no: 'PR1004',
    category: 'lighting',
    batches: [],
    barcode: '620004',
    name: ['Floor lamp, brass', 'Lampadaire, laiton'],
    price: 14995,
    stock: { MTL: 9, 'MTL-DISPLAY': 1, LAV: 3, QUE: 5, DC: 22 }
  },
  {
    no: 'PR1005',
    category: 'bedroom',
    batches: [
      { no: 'PO000229', site: 'DC', date: '2027-01-11', qty: 10, reserved: 7 },
      { no: 'TR000058', site: 'MTL', date: '2027-01-15', qty: 2, reserved: 1 },
      { no: 'PO000244', site: 'DC', date: '2027-03-04', qty: 25, reserved: 0 }
    ],
    barcode: '620005',
    name: ['Queen bed frame, walnut', 'Base de lit grand format, noyer'],
    price: 89900,
    assembly: 9900,
    stock: { MTL: 0, 'MTL-DISPLAY': 1, LAV: 0, QUE: 0, DC: 0 }
  },
  {
    no: 'PR1006',
    category: 'care',
    batches: [],
    barcode: '620006',
    name: ['Wood care oil, 500 ml', "Huile d'entretien pour bois, 500 ml"],
    price: 2499,
    stock: { MTL: 34, 'MTL-DISPLAY': 0, LAV: 18, QUE: 20, DC: 300 }
  },
  {
    no: 'PR1007',
    category: 'care',
    batches: [],
    barcode: '620007',
    name: ['Felt pads, pack of 16', 'Patins de feutre, paquet de 16'],
    price: 699,
    stock: { MTL: 60, 'MTL-DISPLAY': 0, LAV: 44, QUE: 31, DC: 500 }
  },
  {
    no: 'PR1008',
    category: 'living',
    batches: [],
    barcode: '620008',
    name: ['Armchair, moss green', 'Fauteuil, vert mousse'],
    price: 74900,
    stock: { MTL: 2, 'MTL-DISPLAY': 1, LAV: 0, QUE: 3, DC: 9 }
  },
  {
    no: 'PR1009',
    category: 'living',
    batches: [],
    barcode: '620009',
    name: ['Coffee table, oak', 'Table basse, chêne'],
    price: 39900,
    assembly: 2500,
    stock: { MTL: 3, 'MTL-DISPLAY': 1, LAV: 4, QUE: 1, DC: 18 }
  },
  {
    no: 'PR1010',
    category: 'dining',
    batches: [],
    barcode: '620010',
    name: ['Bench, solid maple 60"', 'Banc, érable massif 60 po'],
    price: 44900,
    stock: { MTL: 1, 'MTL-DISPLAY': 1, LAV: 2, QUE: 0, DC: 11 }
  },
  {
    no: 'PR1011',
    category: 'bedroom',
    batches: [],
    barcode: '620011',
    name: ['Night table, walnut', 'Table de chevet, noyer'],
    price: 27900,
    assembly: 2500,
    stock: { MTL: 4, 'MTL-DISPLAY': 1, LAV: 2, QUE: 2, DC: 16 }
  },
  {
    no: 'PR1012',
    category: 'bedroom',
    batches: [],
    barcode: '620012',
    name: ['Queen mattress, firm', 'Matelas grand format, ferme'],
    price: 99900,
    stock: { MTL: 0, 'MTL-DISPLAY': 1, LAV: 1, QUE: 3, DC: 7 }
  },
  {
    no: 'PR1013',
    category: 'lighting',
    batches: [],
    barcode: '620013',
    name: ['Pendant light, linen', 'Suspension, lin'],
    price: 21900,
    stock: { MTL: 5, 'MTL-DISPLAY': 1, LAV: 0, QUE: 2, DC: 13 }
  },
  {
    no: 'PR1014',
    category: 'living',
    batches: [],
    barcode: '620014',
    name: ['Wool rug, 8 x 10', 'Tapis de laine, 8 x 10'],
    price: 64900,
    stock: { MTL: 1, 'MTL-DISPLAY': 1, LAV: 1, QUE: 0, DC: 4 }
  }
]
export const productOf = (no: string): Product => PRODUCTS.find((p) => p.no === no) ?? PRODUCTS[0]

export interface Customer {
  no: string
  name: string
  phone: string
  email?: string
  address: string
}

export const CUSTOMERS: Customer[] = [
  {
    no: 'CA000012',
    name: 'Marie-Claude Bouchard',
    phone: '514 555-0142',
    address: '4120, rue Saint-Denis, Montréal QC H2W 2M5'
  },
  {
    no: 'CA000027',
    name: 'Rénovations Lavoie inc.',
    phone: '450 555-0188',
    address: '88, boul. des Laurentides, Laval QC H7G 2T3'
  },
  {
    no: 'CA000031',
    name: 'David Chen',
    phone: '613 555-0117',
    address: '210 Elgin Street, Ottawa ON K2P 1L5'
  },
  {
    no: 'CA000044',
    name: 'Sophie Tremblay-Gagnon',
    phone: '514 555-0163',
    address: '15, avenue Laurier Ouest, Montréal QC H2T 2N3'
  }
]

export type TaxKey = 'standard' | 'ontario' | 'firstNations' | 'diplomat' | 'export'

export interface TaxChoice {
  key: TaxKey
  name: Bi
  hint: Bi
  /** Asks for a certificate or card number. */
  needsRef?: boolean
  rates: { name: Bi; rate: number }[]
}

export const TAXES: TaxChoice[] = [
  {
    key: 'standard',
    name: ['Standard - Quebec', 'Standard - Québec'],
    hint: ['GST 5% + QST 9.975%', 'TPS 5 % + TVQ 9,975 %'],
    rates: [
      { name: ['GST', 'TPS'], rate: 0.05 },
      { name: ['QST', 'TVQ'], rate: 0.09975 }
    ]
  },
  {
    key: 'ontario',
    name: ['Delivered in Ontario', 'Livré en Ontario'],
    hint: ['HST 13%', 'TVH 13 %'],
    rates: [{ name: ['HST', 'TVH'], rate: 0.13 }]
  },
  {
    key: 'firstNations',
    name: ['First Nations exemption', 'Exemption Premières Nations'],
    hint: ['Status card number required', 'Numéro de carte de statut requis'],
    needsRef: true,
    rates: []
  },
  {
    key: 'diplomat',
    name: ['Diplomatic exemption', 'Exemption diplomatique'],
    hint: ['Card number required', 'Numéro de carte requis'],
    needsRef: true,
    rates: []
  },
  {
    key: 'export',
    name: ['Shipped outside Canada', 'Expédié hors du Canada'],
    hint: ['Zero-rated', 'Détaxé'],
    rates: []
  }
]
export const taxOf = (key: TaxKey): TaxChoice => TAXES.find((t) => t.key === key) ?? TAXES[0]

export const STAFF = ['Julie Paquette', 'Marc-André Roy', 'Nadia Haddad', 'Kevin Ouellet']

export interface Discount {
  kind: 'percent' | 'amount'
  /** Percent, or cents. */
  value: number
}

export type Stage = 'ready' | 'transit' | 'backorder' | 'fulfilled'

export interface Line {
  id: number
  no: string
  qty: number
  price: number
  discount?: Discount
  /** Who approved what the cashier may not do alone: its discount, its price, its late return. */
  discountBy?: string
  priceBy?: string
  returnBy?: string
  source: string
  /** Taken from a batch still to arrive: its date. */
  arrives?: string
  /** On an order: the customer leaves with this one today. */
  now?: boolean
  assembly?: boolean
  tax?: TaxKey
  staff?: string
  note?: string
  /** Brought back: the receipt it was sold on. Its quantity counts below zero. */
  returnOf?: string
  /** A stored order's line: where it stands, its quantity as stored, cancelled since. */
  stage?: Stage
  storedQty?: number
  cancelled?: boolean
}

export type Tender =
  'cash' | 'debit' | 'visa' | 'mastercard' | 'amex' | 'cheque' | 'gift' | 'credit' | 'account'

export interface TenderChoice {
  key: Tender
  name: Bi
  /** What the cashier types with it. */
  fields: { key: string; name: Bi }[]
  needsCustomer?: boolean
}

const CARD: TenderChoice['fields'] = [
  { key: 'approval', name: ['Approval code', "Code d'autorisation"] },
  { key: 'last4', name: ['Last 4 digits', '4 derniers chiffres'] }
]

export const TENDERS: TenderChoice[] = [
  { key: 'cash', name: ['Cash', 'Comptant'], fields: [] },
  { key: 'debit', name: ['Debit', 'Débit'], fields: CARD },
  { key: 'visa', name: ['Visa', 'Visa'], fields: CARD },
  { key: 'mastercard', name: ['Mastercard', 'Mastercard'], fields: CARD },
  { key: 'amex', name: ['Amex', 'Amex'], fields: CARD },
  {
    key: 'cheque',
    name: ['Cheque', 'Chèque'],
    fields: [
      { key: 'number', name: ['Cheque number', 'Numéro du chèque'] },
      { key: 'bank', name: ['Bank', 'Banque'] }
    ]
  },
  {
    key: 'gift',
    name: ['Gift card', 'Carte-cadeau'],
    fields: [{ key: 'number', name: ['Card number (scan)', 'Numéro de la carte (balayer)'] }]
  },
  { key: 'credit', name: ['Store credit', 'Crédit en magasin'], fields: [], needsCustomer: true },
  { key: 'account', name: ['On account', 'Au compte'], fields: [], needsCustomer: true }
]
export const tenderOf = (key: Tender): TenderChoice =>
  TENDERS.find((t) => t.key === key) ?? TENDERS[0]

export interface Payment {
  id: number
  tender: Tender
  amount: number
  details?: string
  /** Cash handed back with it. */
  change?: number
}

export interface Cart {
  lines: Line[]
  mode: Mode
  customer?: Customer
  pickupStore: string
  address: string
  date: string
  discount?: Discount
  discountBy?: string
  tax: TaxKey
  taxRef: string
  staff: string
  note: string
  payments: Payment[]
  /** A stored customer order, its lines loaded back into the cart. */
  order?: { no: string; deposit: number }
  /** The header of a loaded order was changed. */
  touched?: boolean
  /** Handing over the ready lines of a loaded order: only they are paid and leave. */
  handingOver?: boolean
}

export const emptyCart = (): Cart => ({
  lines: [],
  mode: 'now',
  pickupStore: 'MTL',
  address: '',
  date: '2027-01-08',
  tax: 'standard',
  taxRef: '',
  staff: STAFF[0],
  note: '',
  payments: []
})

let lastId = 100
export const nextId = (): number => ++lastId

/** Where a line would come from: this store when it has enough, else the first site that does. */
export function defaultSource(product: Product, qty: number, mode: Mode): string {
  if (mode === 'now' || (product.stock.MTL ?? 0) >= qty) return 'MTL'
  return SITES.find((s) => !s.here && (product.stock[s.id] ?? 0) >= qty)?.id ?? 'DC'
}

export const newLine = (product: Product, qty: number, mode: Mode): Line => ({
  id: nextId(),
  no: product.no,
  qty,
  price: product.price,
  source: defaultSource(product, qty, mode)
})

const discountOn = (gross: number, d?: Discount): number =>
  !d ? 0 : Math.min(gross, d.kind === 'percent' ? Math.round((gross * d.value) / 100) : d.value)

export function lineTotal(line: Line): number {
  if (line.cancelled) return 0
  const gross = line.price * line.qty
  const net = gross - discountOn(gross, line.discount)
  return line.returnOf ? -net : net
}

/** A line's assembly, shown under it. */
export const assemblyOf = (line: Line): number =>
  line.assembly && !line.cancelled ? (productOf(line.no).assembly ?? 0) * line.qty : 0

const DELIVERY_FEE = 8900

export interface Totals {
  subtotal: number
  discount: number
  delivery: number
  taxes: { name: Bi; amount: number }[]
  total: number
  deposit: number
  paid: number
  /** Left to pay; below zero: to give back. */
  balance: number
  units: number
}

export function totalsOf(cart: Cart): Totals {
  const lines = cart.lines.filter(
    (l) => !l.cancelled && l.stage !== 'fulfilled' && (!cart.handingOver || l.stage === 'ready')
  )
  const amounts = lines.map((l) => ({ line: l, amount: lineTotal(l) + assemblyOf(l) }))
  const subtotal = amounts.reduce((sum, a) => sum + a.amount, 0)
  const sold = amounts.reduce((sum, a) => sum + (a.line.returnOf ? 0 : a.amount), 0)
  const discount = discountOn(sold, cart.discount)
  const delivery =
    cart.mode === 'delivery' && lines.some((l) => !l.now && !l.returnOf) ? DELIVERY_FEE : 0
  const taxes = new Map<string, { name: Bi; amount: number }>()
  const tax = (base: number, key: TaxKey): void => {
    for (const r of taxOf(key).rates) {
      const row = taxes.get(r.name[0]) ?? { name: r.name, amount: 0 }
      row.amount += base * r.rate
      taxes.set(r.name[0], row)
    }
  }
  for (const { line, amount } of amounts) {
    const share = line.returnOf || sold === 0 ? 0 : (discount * amount) / sold
    tax(amount - share, line.tax ?? cart.tax)
  }
  tax(delivery, cart.tax)
  const rounded = [...taxes.values()].map((x) => ({ ...x, amount: Math.round(x.amount) }))
  const total = subtotal - discount + delivery + rounded.reduce((sum, x) => sum + x.amount, 0)
  const paid = cart.payments.reduce((sum, p) => sum + p.amount, 0)
  const deposit = Math.min(cart.order?.deposit ?? 0, Math.max(total, 0))
  return {
    subtotal,
    discount,
    delivery,
    taxes: rounded,
    total,
    deposit,
    paid,
    balance: total - deposit - paid,
    units: lines.reduce((sum, l) => sum + l.qty, 0)
  }
}

/** Cash has no pennies: the nearest five cents. */
export const toNickel = (cents: number): number => Math.round(cents / 5) * 5

/** A loaded order that is no longer as stored. */
export const isChanged = (cart: Cart): boolean =>
  !!cart.order &&
  (!!cart.touched || cart.lines.some((l) => l.cancelled || !l.stage || l.qty !== l.storedQty))

/** Something of this cart stays behind: a customer order, not (only) a cash and carry sale. */
export const isOrder = (cart: Cart): boolean =>
  !!cart.order || (cart.mode !== 'now' && cart.lines.some((l) => !l.now && !l.returnOf))

const stored = (no: string, qty: number, source: string, stage: Stage): Line => ({
  id: nextId(),
  no,
  qty,
  price: productOf(no).price,
  source,
  stage,
  storedQty: qty
})

export interface Found {
  no: string
  kind: 'order' | 'held' | 'receipt'
  date: string
  status: Bi
  /** A receipt's tender: its refund goes back on it. */
  paidWith?: Tender
  cart: Cart
}

export const FOUND: Found[] = [
  {
    no: 'MTL000123',
    kind: 'order',
    date: '2026-12-15',
    status: ['Partly ready', 'Prête en partie'],
    cart: {
      ...emptyCart(),
      mode: 'pickup',
      customer: CUSTOMERS[0],
      staff: STAFF[2],
      date: '2026-12-29',
      order: { no: 'MTL000123', deposit: 60000 },
      lines: [
        stored('PR1002', 4, 'MTL', 'ready'),
        stored('PR1004', 1, 'MTL', 'ready'),
        { ...stored('PR1001', 1, 'DC', 'transit'), assembly: true }
      ]
    }
  },
  {
    no: 'MTL000119',
    kind: 'order',
    date: '2026-12-11',
    status: ['Open', 'Ouverte'],
    cart: {
      ...emptyCart(),
      mode: 'delivery',
      customer: CUSTOMERS[2],
      address: CUSTOMERS[2].address,
      tax: 'ontario',
      date: '2027-01-14',
      order: { no: 'MTL000119', deposit: 0 },
      lines: [
        stored('PR1003', 1, 'QUE', 'ready'),
        stored('PR1005', 1, 'DC', 'backorder'),
        stored('PR1006', 2, 'MTL', 'fulfilled')
      ]
    }
  },
  {
    no: '#14',
    kind: 'held',
    date: '2026-12-23',
    status: ['Held 14:20', 'En attente 14:20'],
    cart: {
      ...emptyCart(),
      customer: CUSTOMERS[3],
      note: 'Revient après avoir vu les lampes',
      lines: [newLine(PRODUCTS[3], 2, 'now'), newLine(PRODUCTS[6], 1, 'now')]
    }
  },
  {
    no: '0001-000482',
    kind: 'receipt',
    date: '2026-12-19',
    status: ['Paid - Visa', 'Payé - Visa'],
    paidWith: 'visa',
    cart: {
      ...emptyCart(),
      customer: CUSTOMERS[0],
      lines: [newLine(PRODUCTS[1], 2, 'now'), newLine(PRODUCTS[5], 3, 'now')]
    }
  },
  {
    no: '0001-000477',
    kind: 'receipt',
    date: '2026-12-18',
    status: ['Paid - Cash', 'Payé - Comptant'],
    paidWith: 'cash',
    cart: { ...emptyCart(), lines: [newLine(PRODUCTS[3], 1, 'now')] }
  },
  {
    no: '0001-000391',
    kind: 'receipt',
    date: '2026-11-09',
    status: ['Paid - Debit', 'Payé - Débit'],
    paidWith: 'debit',
    cart: {
      ...emptyCart(),
      customer: CUSTOMERS[3],
      lines: [newLine(PRODUCTS[8], 1, 'now')]
    }
  }
]

export const MODES: { key: Mode; name: Bi; hint: Bi }[] = [
  { key: 'now', name: ['Take now', 'Emporter'], hint: ['Cash and carry', 'Payer et emporter'] },
  { key: 'pickup', name: ['Pickup', 'Ramassage'], hint: ['Customer order', 'Commande client'] },
  { key: 'delivery', name: ['Delivery', 'Livraison'], hint: ['Customer order', 'Commande client'] }
]

export function discountText(d: Discount, money: (cents: number) => string): string {
  return d.kind === 'percent' ? `-${d.value} %` : `-${money(d.value)}`
}

/** What is typed on a keypad, as cents (or hundredths of a percent). */
export const toCents = (typed: string): number => {
  const n = Number(typed.replace(',', '.'))
  return Number.isFinite(n) ? Math.round(n * 100) : 0
}
export const fromCents = (cents: number): string => (cents / 100).toFixed(2)

/** "3*620004": three of it. */
export function parseEntry(text: string): { qty: number; code: string } {
  const m = /^(\d{1,4})\*(.*)$/.exec(text.trim())
  return m ? { qty: Math.max(1, Number(m[1])), code: m[2].trim() } : { qty: 1, code: text.trim() }
}

/** Every word somewhere in it, whatever the accents. */
export function matches(text: string, ...fields: string[]): boolean {
  const plain = (s: string): string =>
    s
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
  const all = plain(fields.join(' '))
  return plain(text)
    .split(/\s+/)
    .every((word) => all.includes(word))
}

/** Whether a keyboard's text may be an amount on its way: "12.5", "12,50". */
export const isAmount = (typed: string): boolean => /^\d*([.,]\d{0,2})?$/.test(typed)
