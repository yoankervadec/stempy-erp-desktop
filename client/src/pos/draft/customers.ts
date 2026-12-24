import type { Bi, Customer } from './model'

/**
 * DRAFT. A customer as typed at the till: the fields of `/masterdata/customers`
 * (API_GUIDE section 5) a cashier has a use for. The server gives the number and
 * checks everything; `problemsOf` stands in for its refusals.
 */
export type FieldKey =
  | 'name'
  | 'phone'
  | 'email'
  | 'address1'
  | 'address2'
  | 'city'
  | 'province'
  | 'postal'
  | 'country'
  | 'language'
  | 'contact'

export type CustomerEntry = Record<FieldKey, string>

export const FIELDS: { key: FieldKey; name: Bi; required?: boolean }[] = [
  { key: 'name', name: ['Name', 'Nom'], required: true },
  { key: 'phone', name: ['Phone', 'Téléphone'] },
  { key: 'email', name: ['Email', 'Courriel'] },
  { key: 'address1', name: ['Address', 'Adresse'] },
  { key: 'address2', name: ['Apartment, unit', 'Appartement, bureau'] },
  { key: 'city', name: ['City', 'Ville'] },
  { key: 'province', name: ['Province', 'Province'] },
  { key: 'postal', name: ['Postal code', 'Code postal'] },
  { key: 'country', name: ['Country', 'Pays'] },
  { key: 'language', name: ['Language', 'Langue'] },
  { key: 'contact', name: ['Contact, for a company', 'Contact, pour une entreprise'] }
]

const PROVINCES = 'QC ON NB NS PE NL MB SK AB BC YT NT NU'.split(' ')

/** Fields answered with a tap; the others are typed. */
export const CHOICES: Partial<Record<FieldKey, { value: string; name: Bi }[]>> = {
  province: PROVINCES.map((p) => ({ value: p, name: [p, p] })),
  country: [
    { value: 'CA', name: ['Canada', 'Canada'] },
    { value: 'US', name: ['United States', 'États-Unis'] }
  ],
  language: [
    { value: 'fr', name: ['French', 'Français'] },
    { value: 'en', name: ['English', 'Anglais'] }
  ]
}

const digits = (s: string): string => s.replace(/\D/g, '')

/** What was searched for and not found starts the form: a phone, an email or a name. */
export function newEntry(searched = ''): CustomerEntry {
  const text = searched.trim()
  const at: FieldKey = text.includes('@')
    ? 'email'
    : digits(text).length >= 7 && !/[a-z]/i.test(text)
      ? 'phone'
      : 'name'
  const blank: CustomerEntry = {
    name: '',
    phone: '',
    email: '',
    address1: '',
    address2: '',
    city: '',
    province: 'QC',
    postal: '',
    country: 'CA',
    language: 'fr',
    contact: ''
  }
  return { ...blank, [at]: tidy(at, text, 'CA') }
}

/** Written as the server wants it, once the field is left. */
export function tidy(key: FieldKey, value: string, country: string): string {
  const text = value.trim()
  if (key === 'phone' && digits(text).length === 10 && !/ext/i.test(text)) {
    const d = digits(text)
    return `${d.slice(0, 3)} ${d.slice(3, 6)}-${d.slice(6)}`
  }
  if (key === 'province') return text.toUpperCase()
  if (key === 'postal' && country === 'CA') {
    const code = text.toUpperCase().replace(/[\s-]/g, '')
    return code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : text.toUpperCase()
  }
  return text
}

export function problemsOf(e: CustomerEntry): Partial<Record<FieldKey, Bi>> {
  const problems: Partial<Record<FieldKey, Bi>> = {}
  if (!e.name.trim()) problems.name = ['A name is needed.', 'Un nom est requis.']
  if (e.phone && (digits(e.phone).length < 7 || !/^[\d\s+().-]+(ext\. \d+)?$/.test(e.phone))) {
    problems.phone = ['Not a phone number.', "Ce n'est pas un numéro de téléphone."]
  }
  if (e.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.email)) {
    problems.email = ['Not an email address.', "Ce n'est pas une adresse courriel."]
  }
  if (e.country === 'CA') {
    if (e.province && !PROVINCES.includes(e.province)) {
      problems.province = ['Unknown province.', 'Province inconnue.']
    }
    if (e.postal && !/^[A-Z]\d[A-Z] \d[A-Z]\d$/.test(e.postal)) {
      problems.postal = ['Written as H2W 2M5.', "S'écrit comme H2W 2M5."]
    }
  }
  return problems
}

/** Customers this may already be: the same phone or email, or every word of the name. */
export function lookalikes(e: CustomerEntry, customers: Customer[]): Customer[] {
  const plain = (s: string): string =>
    s
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
  const phone = digits(e.phone)
  const words = plain(e.name).split(/\s+/).filter(Boolean)
  return customers
    .filter(
      (c) =>
        (phone.length >= 7 && digits(c.phone).endsWith(phone)) ||
        (!!e.email && plain(c.email ?? '') === plain(e.email)) ||
        (words.join('').length >= 3 && words.every((w) => plain(c.name).includes(w)))
    )
    .slice(0, 3)
}

/** On one line, as the cart shows it. */
export function customerOf(e: CustomerEntry, no: string): Customer {
  const street = [e.address1, e.address2].filter(Boolean).join(', ')
  const town = [e.city, street && e.province, e.postal].filter(Boolean).join(' ')
  return {
    no,
    name: e.name,
    phone: e.phone,
    email: e.email || undefined,
    address: [street, town, e.country === 'US' && 'USA'].filter(Boolean).join(', ')
  }
}
