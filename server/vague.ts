import type { Field } from '../shared/types.ts'

/** Fixed list. Words here are always Unclear, whatever the AI says. */
const GROUPS: { field: Field; label: string; words: string[] }[] = [
  { field: 'deadline', label: 'Deadline', words: ['as soon as possible', 'asap', 'a\\.s\\.a\\.p', 'quickly', 'quick', 'soon', 'urgently', 'urgent', 'immediately', 'fast', 'shortly', '(?:a |in )*few (?:days|weeks)', 'no rush', 'whenever you can'] },
  { field: 'budget', label: 'Budget', words: ['cheap', 'affordable', 'low[- ]budget', 'small budget', 'tight budget', 'low[- ]cost', 'reasonable (?:price|budget|rate|cost)', 'not too (?:expensive|costly)', 'best price', 'good price'] },
  { field: 'pages', label: 'Amount', words: ['(?:a )?few pages', 'some pages', 'several pages', 'a couple of pages'] },
  { field: 'design', label: 'Style', words: ['modern', 'simple', 'clean', 'nice', 'beautiful', 'attractive', 'professional', 'premium', 'classy', 'elegant', 'stylish', 'cool', 'catchy', 'fancy', 'unique', 'creative', 'eye[- ]catching', 'good[- ]looking', 'user[- ]friendly', 'minimal', 'minimalist', 'trendy', 'fresh look', 'wow'] },
  { field: 'features', label: 'Features', words: ['all the (?:basic|usual|normal|standard) (?:features|things|stuff|pages)', '(?:basic|usual|normal|standard) (?:features|things|stuff)', 'and so on', 'etc', 'something like that'] },
]

/** Phrases where the word is not describing the project. They are skipped. */
const NOT_VAGUE = /\b(?:quick (?:question|call|chat|note)|fast[- ]food|dry clean\w*|clean water|(?:get|getting) back (?:to \w+ )?soon|(?:talk|speak|see you) soon|nice to (?:meet|e-meet)\b|professional (?:photo\w*|camera\w*|course\w*))/gi

const PATTERNS = GROUPS.map(g => ({ ...g, re: new RegExp(`(?<![\\p{L}\\p{N}])(?:${g.words.join('|')})(?![\\p{L}\\p{N}])`, 'giu') }))

export interface VagueHit { field: Field; label: string; word: string; start: number; end: number }

export function findVague(text: string): VagueHit[] {
  const skip = [...text.matchAll(NOT_VAGUE)].map(m => [m.index, m.index + m[0].length] as const)
  const hits: VagueHit[] = []
  for (const p of PATTERNS) {
    for (const m of text.matchAll(p.re)) {
      const start = m.index, end = start + m[0].length
      if (skip.some(([a, b]) => start < b && end > a) || hits.some(h => start < h.end && end > h.start)) continue
      hits.push({ field: p.field, label: p.label, word: m[0], start, end })
    }
  }
  return hits.sort((a, b) => a.start - b.start)
}

/** A date or a number makes "soon, by 10 January" concrete. */
export const isConcrete = (text: string) =>
  /\p{N}|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b|\b(?:mon|tues|wednes|thurs|fri|satur|sun)day\b|\b(?:today|tonight|tomorrow)\b/iu.test(text)
