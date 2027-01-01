import type { Item } from './types.ts'

const WORDS = ['two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
const COUNT = new RegExp(`(?<![\\p{L}\\p{N}])(\\d+|${WORDS.join('|')})[\\s-]+(?:(?!more|extra|other)[\\p{L}\\p{M}]+\\s+)?(?:pages?(?![\\p{L}])|பக்க|पेज|पन्न)`, 'giu')

/** "three-page website" gives "3", "5 pages" gives "5". */
export const pageCounts = (text: string) =>
  [...text.matchAll(COUNT)].map(m => { const n = WORDS.indexOf(m[1]!.toLowerCase()); return n < 0 ? m[1]! : String(n + 2) })

const NAME = /(?<![\p{L}\p{M}])(?:home|about|contact|services?|gallery|menu|products?|portfolio|blog|faqs?|testimonials|reviews|pricing|team|முகப்பு|தொடர்பு|மெனு|होम|संपर्क|मेनू)(?![\p{L}\p{M}])/giu
/** "5 pages: Home, About" or "pages like Home". */
const LIST = /pages?\s*(?:[:(\u2013-]|like\b|such as\b|namely\b|are\b)\s*(?=\p{L})/iu
/** "Keep all 12 pages": the pages exist already, so there is nothing to ask. */
const EXISTING = /\b(?:keep|existing|same|all)\b[^.!?\n]{0,15}\bpages?\b/i

const words = (i: Item) => `${i.value} ${i.quote}`
export const givesCount = (i: Item) => i.field === 'pages' && pageCounts(words(i)).length > 0
export const givesNames = (i: Item, text = words(i)) => {
  if (!givesCount(i)) return true
  const names = new Set((text.match(NAME) ?? []).map(n => n.toLowerCase())).size
  return LIST.test(text) || names >= Math.max(2, Number(pageCounts(words(i))[0]))
}

export const PAGE_NAMES = 'Page names'
export const isNamesLine = (i: Item) => i.field === 'pages' && i.label === PAGE_NAMES

/** A number of pages is clear, but which pages they are can still be missing. */
export function needsPageNames(items: Item[], text: string) {
  const pages = items.filter(i => i.field === 'pages')
  return pages.length > 0 && pages.every(i => i.status === 'confirmed' && givesCount(i) && !givesNames(i) && !givesNames(i, text)) &&
    Number(pageCounts(words(pages[0]!))[0]) > 1 && !EXISTING.test(text)
}

export const pageNamesLine = (id: string): Item => ({
  id, field: 'pages', label: PAGE_NAMES, value: 'To be confirmed', status: 'missing', quote: '', start: null, end: null, reason: 'The message says how many pages, but not which ones.',
})
export const PAGE_NAMES_ASK = 'Which pages do you want? Please list their names.'
