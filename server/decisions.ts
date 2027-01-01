import { PAY_WORDS, SELL_WORDS } from './languages.ts'
import { contentPartsAsk, isPartsLine } from '../shared/content.ts'
import { isNamesLine, PAGE_NAMES_ASK } from '../shared/pages.ts'
import type { Field, Item, ProjectType } from '../shared/types.ts'

interface Decision { field: Field; label: string; ask: string; only?: ProjectType[]; byType?: Partial<Record<ProjectType, { label?: string; ask?: string }>> }

/**
 * The fixed decision list, most important first. Every request is compared with it,
 * and the order also decides which questions are asked first.
 */
export const DECISIONS: Decision[] = [
  { field: 'purpose', label: 'Project and purpose', ask: 'What would you like us to make, and what should it help you do?' },
  { field: 'features', label: 'Features', ask: 'What should visitors be able to do on it?', only: ['website', 'app', 'other'], byType: { app: { ask: 'What are the main things people should be able to do in the app?' }, other: { ask: 'What must the finished work include?' } } },
  { field: 'payment', label: 'Online payment', ask: 'Should customers pay online, or only place an order or booking?', only: ['website', 'app'] },
  { field: 'deadline', label: 'Deadline', ask: 'By which date do you need it ready?' },
  { field: 'budget', label: 'Budget', ask: 'What budget range do you have in mind?' },
  { field: 'content', label: 'Content', ask: 'Who will give the text, photos and logo?', byType: { video: { ask: 'Who will give the script, clips and music?' }, writing: { ask: 'Who will give the facts and source material?' }, design: { ask: 'What exact text, logo or pictures should it include?' } } },
  { field: 'pages', label: 'Pages', ask: 'How many pages do you need, and which ones?', only: ['website', 'design', 'video', 'writing'], byType: { design: { label: 'Amount and sizes', ask: 'How many designs do you need, and in which sizes?' }, video: { label: 'Amount and length', ask: 'How many videos do you need, and how long should each be?' }, writing: { label: 'Amount and length', ask: 'How many pieces do you need, and how long should each be?' } } },
  { field: 'design', label: 'Design', ask: 'Can you share one or two examples you like, and say what you like in them?' },
  { field: 'done', label: 'What counts as done', ask: 'What must be working or delivered for you to call this finished?' },
  { field: 'revisions', label: 'Revisions', ask: 'How many rounds of changes do you expect after the first version?' },
  { field: 'hosting', label: 'Hosting and domain', ask: 'Do you already have a domain name and hosting?', only: ['website', 'app'], byType: { app: { label: 'App stores and hosting', ask: 'Where should the app be available: Android, iPhone or web?' } } },
]

const SELLS = /\b(?:order(?:s|ing)?|shop(?:ping)?|sell(?:s|ing)?|store|cart|book(?:ing|ings)|tickets?|subscriptions?|e-?commerce|donat\w+)\b/i
const PAYS = /\b(?:pay(?:ment|ments|ing|s)?|upi|gpay|razorpay|stripe|cash on delivery|cod|card)\b/i

export const fieldRank = (field: Field) => {
  const i = DECISIONS.findIndex(d => d.field === field)
  return i < 0 ? DECISIONS.length : i
}

export function describe(field: Field, type: ProjectType) {
  const d = DECISIONS.find(x => x.field === field)
  return { label: d?.byType?.[type]?.label ?? d?.label ?? 'Other', ask: d?.byType?.[type]?.ask ?? d?.ask ?? 'Can you tell us more about this?' }
}

/** Decisions the client never mentioned. */
export function findGaps(type: ProjectType, message: string, items: Item[]): Field[] {
  const known = new Set(items.map(i => i.field))
  return DECISIONS.filter(d => {
    if (known.has(d.field)) return false
    if (d.only && !d.only.includes(type)) return false
    // Payment is only worth asking when something is ordered, booked or sold.
    if (d.field === 'payment') return !PAYS.test(message) && !PAY_WORDS.test(message) &&
      items.some(i => i.field === 'features' && (SELLS.test(i.quote) || SELL_WORDS.test(i.quote)))
    return true
  }).map(d => d.field)
}

/** A safe question for an item, used when the AI gives none or a poor one. */
export function plainQuestion(item: Item, type: ProjectType): string {
  if (item.status === 'missing') return isNamesLine(item) ? PAGE_NAMES_ASK : isPartsLine(item) ? contentPartsAsk(item) : describe(item.field, type).ask
  const words = item.quote.length > 60 ? item.quote.slice(0, 57).trimEnd() + '...' : item.quote
  const extra: Partial<Record<Field, string>> = {
    deadline: 'By which date do you need it ready?',
    budget: 'What budget range do you have in mind?',
    design: 'Can you share an example that looks that way to you?',
    pages: 'How many exactly, and which ones?',
  }
  return `You wrote \u201c${words}\u201d. ${extra[item.field] ?? 'What exactly do you mean by that?'}`
}
