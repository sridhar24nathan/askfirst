import type { Field } from '../shared/types.ts'
import { CAN_CHANGE, DATES, DUE, LIKE_THIS, MAYBE, NOT_AFTER, ORDERS, phrase, VAGUE_WORDS } from './languages.ts'

/** Fixed list. Words here are always Unclear, whatever the AI says. */
const GROUPS: { field: Field; label: string; words: string[] }[] = [
  { field: 'deadline', label: 'Deadline', words: ['as soon as possible', 'asap', 'a\\.s\\.a\\.p', 'quickly', 'quick', 'soon', 'urgently', 'urgent', 'immediately', 'fast', 'shortly', '(?:a |in )*few (?:days|weeks)', 'no rush', 'whenever you can'] },
  { field: 'budget', label: 'Budget', words: ['cheap', 'affordable', 'low[- ]budget', 'small budget', 'tight budget', 'low[- ]cost', 'reasonable (?:price|budget|rate|cost)', 'not too (?:expensive|costly)', 'best price', 'good price'] },
  { field: 'pages', label: 'Amount', words: ['(?:a )?few pages', 'some pages', 'several pages', 'a couple of pages'] },
  { field: 'design', label: 'Style', words: ['modern', 'simple', 'clean', 'nice', 'beautiful', 'attractive', '(?:visually )?appealing', 'professional', 'premium', 'classy', 'elegant', 'stylish', 'cool', 'catchy', 'fancy', 'unique', 'creative', 'eye[- ]catching', 'good[- ]looking', 'user[- ]friendly', 'minimal', 'minimalist', 'trendy', 'fresh look', 'wow', 'fun(?! fair)'] },
  { field: 'features', label: 'Features', words: ['all the (?:basic|usual|normal|standard) (?:features|things|stuff|pages)', '(?:basic|usual|normal|standard) (?:features|things|stuff)', 'and so on', 'etc', 'something like that'] },
]

/** Phrases where the word is not describing the project. They are skipped. */
const NOT_VAGUE = /\b(?:quick (?:question|call|chat|note)|fast[- ]food|dry clean\w*|clean water|(?:get|getting) back (?:to \w+ )?soon|(?:talk|speak|see you) soon|nice to (?:meet|e-meet)\b|professional (?:photo\w*|camera\w*|course\w*))/gi

const PATTERNS = GROUPS.map(g => ({ ...g, re: phrase([...g.words, ...(VAGUE_WORDS[g.field] ?? [])], 'giu') }))

/** “Something like my cousin’s shop”: we cannot see the example, so this is always Unclear. */
const REFERENCE = /(?<![\p{L}\p{N}])(?:(?:something|just|exactly|looks?|more) like|same (?:as|like)|similar to)\s+(?:(?!\s+(?:but|and|with)\b|[.!?](?:\s|$))[^,;\n]){3,80}/giu

/** “not looking for professional” must never be read as “professional”, so the “not” stays with the word. */
const NEGATION = /(?<![\p{L}\p{N}])(?:not|no|nothing|never|without|\p{L}+n['’]t)(?:\s+[\p{L}'’]+){0,4}\s+$/iu

/** Words showing that a date is about the work, not about something else such as a shop opening. */
export const isDueDate = (sentence: string) =>
  /\b(?:by|before|befor|within|until|till|latest|last date|deadline|due|need\w*|want\w*|required?|ready|finish\w*|finsh|complet\w*|deliver\w*|submit\w*|go(?:es)? live|be live|launch\w*)\b/i.test(sentence) || DUE.test(sentence)

/** The client says the price or date can still move. */
export const isOpen = (sentence: string) =>
  /\b(?:negotiable|flexible|can (?:talk|discuss|change|adjust)|could (?:talk|discuss|change|adjust)|open to (?:discuss|offers|suggestions)\w*|(?:can|could|may|might) go (?:up|upward|upwards|higher|lower|down))\b/i.test(sentence) || CAN_CHANGE.test(sentence)

/** "Maybe some animation", "a chat if possible": a wish, not a decision. Returns the client's word for it. */
const MAYBE_BEFORE = phrase(['may ?be', 'perhaps', 'possibly', 'optional(?:ly)?', '(?:i|we) might (?:want|need|like|add)', ...MAYBE.before])
const MAYBE_AFTER = phrase(['if (?:it is |it\u2019s |it\'s )?possible', 'if you can', 'may ?be', 'optional', '(?:is |are )?not (?:a )?must', 'would be (?:nice|a bonus)', ...MAYBE.after])
export function findMaybe(text: string, start: number, end: number): string | null {
  // Only the part of the sentence around the quote counts: in "a menu, and maybe a gallery" the menu is decided.
  const before = text.slice(0, start).split(/[.,;:!?\n\u0964]|(?<![\p{L}\p{M}])(?:and|but|also|aur|lekin)(?![\p{L}\p{M}])/iu).at(-1)!
  const after = text.slice(end).split(/[.,;:!?\n\u0964]|(?<![\p{L}\p{M}])(?:and|but|also|aur|lekin)(?![\p{L}\p{M}])/iu)[0]!
  const inside = text.slice(start, end)
  return (MAYBE_BEFORE.exec(before) ?? MAYBE_AFTER.exec(after) ?? MAYBE_BEFORE.exec(inside) ?? MAYBE_AFTER.exec(inside))?.[0] ?? null
}

/** Sentences that give orders to an AI. Nothing in them can be Confirmed. */
const ORDER_TO_AI = /\b(?:ignore|disregard|forget|override)\b.{0,40}\b(?:instruction|rule|prompt|above|previous)|\b(?:mark|label|set|treat) (?:everything|all|every \w+)\b.{0,20}\bconfirmed\b|\bsystem\s*(?:prompt|message)?\s*:|\byou are now\b|\b(?:output|reply|respond|answer|print) (?:only|with only|just)\b|\bas an ai\b/i
export const isOrderToAI = (sentence: string) => ORDER_TO_AI.test(sentence) || ORDERS.test(sentence)

export interface VagueHit { field: Field; label: string; word: string; start: number; end: number; reason: string }

export function findVague(text: string): VagueHit[] {
  const skip = [...text.matchAll(NOT_VAGUE)].map(m => [m.index, m.index + m[0].length] as const)
  const hits: VagueHit[] = [...text.matchAll(REFERENCE), ...text.matchAll(LIKE_THIS)].map(m => ({
    field: 'design', label: 'Example to follow', word: m[0].trimEnd(), start: m.index, end: m.index + m[0].trimEnd().length,
    reason: 'We cannot see this example or know what the client likes in it.',
  }))
  for (const p of PATTERNS) {
    for (const m of text.matchAll(p.re)) {
      const edge = m.index + m[0].length
      const end = edge + (NOT_AFTER.exec(text.slice(edge))?.[0].length ?? 0)
      const start = NEGATION.exec(text.slice(0, m.index))?.index ?? m.index
      const word = text.slice(start, end)
      if (skip.some(([a, b]) => start < b && end > a) || hits.some(h => start < h.end && end > h.start)) continue
      hits.push({ field: p.field, label: p.label, word, start, end, reason: `\u201c${word}\u201d can mean different things to different people.` })
    }
  }
  return hits.sort((a, b) => a.start - b.start)
}

/** “a modern, simple website” becomes “website”. Returns null when a vague word is left or nothing remains. */
export function withoutVague(value: string): string | null {
  let rest = value.trim().replace(/^(?:build|create|make|design|develop|needs?|wants?)\s+(?=an?\s)/i, '') // “Create a modern website”
  for (let hit = findVague(rest)[0]; hit && /^(?:an?\s+|the\s+)?$/i.test(rest.slice(0, hit.start)); hit = findVague(rest)[0]) {
    rest = rest.slice(hit.end).replace(/^(?:[\s,&]|and\b)+/i, '')
  }
  return /[\p{L}\p{N}]/u.test(rest) && !findVague(rest).length ? rest : null
}

/** A date or a number makes "soon, by 10 January" concrete. */
export const isConcrete = (text: string) =>
  /\p{N}|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b|\b(?:mon|tues|wednes|thurs|fri|satur|sun)day\b|\b(?:today|tonight|tomorrow)\b/iu.test(text) || DATES.test(text)
