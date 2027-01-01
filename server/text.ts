/** Plain text checks. No AI is used in this file. */
import { GREETINGS } from './languages.ts'

const SAME: Record<string, string> = { '\u2018': "'", '\u2019': "'", '\u201c': '"', '\u201d': '"', '\u2013': '-', '\u2014': '-' }

/** Lower-cases, joins spaces and straightens quote marks, and remembers where each character came from. */
function normalise(text: string) {
  let out = ''
  const from: number[] = []
  for (let i = 0; i < text.length; i++) {
    const raw = text[i]!
    if (/\s/.test(raw)) {
      if (out && !out.endsWith(' ')) { out += ' '; from.push(i) }
      continue
    }
    const low = (SAME[raw] ?? raw).toLowerCase()
    for (const ch of low) { out += ch; from.push(i) }
  }
  return { out, from }
}

const isWord = (ch: string | undefined) => !!ch && /[\p{L}\p{N}\p{M}]/u.test(ch)

/** Finds the quote in the message, ignoring only spacing, capitals and curly quote marks. Whole words only. */
export function findQuote(message: string, quote: string): { start: number; end: number } | null {
  const q = normalise(quote.replace(/^[\s"'\u201c\u201d\u2018\u2019]+|[\s"'\u201c\u201d\u2018\u2019]+$/g, '')).out.trim()
  if (!/[\p{L}\p{N}]/u.test(q)) return null
  const m = normalise(message)
  for (let at = m.out.indexOf(q); at >= 0; at = m.out.indexOf(q, at + 1)) {
    const end = at + q.length
    const cutsStart = isWord(q[0]) && isWord(m.out[at - 1])
    const cutsEnd = isWord(q.at(-1)) && isWord(m.out[end])
    if (!cutsStart && !cutsEnd) return { start: m.from[at]!, end: m.from[end - 1]! + 1 }
  }
  return null
}

export interface Span { text: string; start: number; end: number }

const ABBREVIATION = /(?:^|[\s(])(?:rs|ரூ|रु|रू|e\.g|i\.e|mr|mrs|ms|dr|approx|vs|no|st|etc)$/i

export function splitSentences(message: string): Span[] {
  const spans: Span[] = []
  let start = 0
  const push = (end: number) => {
    const raw = message.slice(start, end)
    const text = raw.trim()
    if (/[\p{L}\p{N}]/u.test(text)) {
      const s = start + raw.indexOf(text)
      spans.push({ text, start: s, end: s + text.length })
    }
    start = end
  }
  for (let i = 0; i < message.length; i++) {
    const ch = message[i]!
    if (ch === '\n') { push(i + 1); continue }
    if (!/[.!?\u0964]/.test(ch)) continue
    const next = message[i + 1]
    if (next !== undefined && !/\s/.test(next)) continue
    const before = message.slice(start, i)
    // "etc." ends a sentence when a capital letter follows; the other short forms do not.
    if (ch === '.' && ABBREVIATION.test(before) && !(/etc$/i.test(before) && /^\s+\p{Lu}/u.test(message.slice(i + 1)))) continue
    push(i + 1)
  }
  push(message.length)
  return spans
}

const SMALL_TALK = new RegExp(`^(?:(?:${GREETINGS.join('|')}|${/hi|hii+|hello|hey|dear|thanks|thank you|thank u|thx|regards|best regards|good (?:morning|afternoon|evening)|hope you are (?:well|doing well|fine)|how are you|namaste|vanakkam|please|pls|sir|madam|ma'am|bro|there|team|all|so much|a lot|very much|in advance/.source})(?:[\\s,!.?\u0964]+|$))+$`, 'i')

/** Sentences that no item quoted, leaving out greetings and thanks. */
export function findUnused(message: string, used: { start: number | null; end: number | null }[]): Span[] {
  return splitSentences(message).filter(s =>
    !SMALL_TALK.test(s.text) && !/^\d+[.)]?$/.test(s.text) && // the "1." of a numbered answer
    !/^[^\s]+(?:\s\S+){0,2}:$/.test(s.text) && // greetings and headings such as "Requirements:"
    !used.some(u => u.start !== null && u.end !== null && u.start < s.end && u.end > s.start))
}
