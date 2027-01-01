import type { Item } from './types.ts'

const PARTS = [
  ['text', /\b(?:texts?|wording|write[- ]?ups?|descriptions?|articles?|copy(?:writing)?)\b|டெக்ஸ்ட்|टेक्स्ट/i],
  ['photos', /\b(?:photos?|photographs?|pictures?|pics?|images?)\b|போட்டோ|புகைப்பட|फोटो|तस्वीर/i],
  ['logo', /\blogos?\b|லோகோ|लोगो/i],
] as const
/** "We will send all content" covers every part. */
const EVERYTHING = /\b(?:everything|contents?|materials?|details?|information|all (?:of )?(?:it|them|that|these))\b/i

const words = (i: Item) => `${i.value} ${i.quote}`
const parts = (text: string) => PARTS.filter(([, re]) => re.test(text)).map(([name]) => name)
const capital = (s: string) => s[0]!.toUpperCase() + s.slice(1)

const PARTS_LINE = /^(?:Text|Photos|Text and photos)(?: and logo)?$/
export const isPartsLine = (i: Item) => i.field === 'content' && PARTS_LINE.test(i.label) && i.reason === PARTS_REASON
const PARTS_REASON = 'The client spoke about one part of the content, but not about this.'

/** The client gave one part, such as photos. Names the parts nobody spoke about, or gives null. */
function openParts(items: Item[], text: string) {
  const content = items.filter(i => i.field === 'content')
  if (!content.length || content.some(i => i.status === 'missing')) return null
  const said = content.map(words).join(' ')
  const known = parts(said) as string[]
  if (!known.length || EVERYTHING.test(said)) return null
  const open = ['text', 'photos'].filter(p => !known.includes(p))
  if (!open.length) return null
  // The logo is asked for only together with something else, and only if it was never mentioned.
  return PARTS[2][1].test(text) ? open : [...open, 'logo']
}

/** "I will send the photos" does not say who gives the text and the logo. */
export function contentPartsLine(items: Item[], text: string, id: string): Item | null {
  const open = openParts(items, text)
  return open && { id, field: 'content', label: capital(open.join(' and ')), value: 'To be confirmed', status: 'missing', quote: '', start: null, end: null, reason: PARTS_REASON }
}

export const contentPartsAsk = (i: Item) => `Who will give the ${i.label.toLowerCase().replace(/^text and photos and/, 'text, photos and')}?`

/** "I will send the photos" cannot fill the line that asks about the text. */
export const otherPart = (line: Item, r: Item) => {
  const given = parts(words(r)) as string[]
  return isPartsLine(line) && given.length > 0 && !EVERYTHING.test(words(r)) && !given.some(p => line.label.toLowerCase().includes(p))
}
