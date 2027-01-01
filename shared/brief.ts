import type { Brief, Field, Item } from './types.ts'

/** Topics with one answer. Two different answers mean we must ask. */
export const ONE_ANSWER: Field[] = ['budget', 'deadline', 'pages']
export const TWO_ANSWERS = 'The message gives more than one answer for this.'
export const DIFFERS = 'This differs from before:'
/** The client gave two answers that cannot both be right. These are asked first. */
export const isConflict = (i: Item) => i.status === 'unclear' && (i.reason === TWO_ANSWERS || i.reason.startsWith(DIFFERS))

const NO = /^(?:no|not wanted:?|no need (?:for|of)|(?:(?:the )?client |we |i )?(?:do|does)(?: not|n['\u2019]t) (?:want|need))\s+(?!more\b|less\b|fewer\b|limits?\b)/i
const NOT_NEEDED = /\s+(?:is |are )?not (?:wanted|needed|required)$/i
/** "No delivery" gives "Delivery". Gives an empty string when the line is something to make, or says two things at once. */
function refusedName(i: Item) {
  const text = i.value.trim().replace(/[.!]+$/, '')
  if (i.status !== 'confirmed' || !['features', 'payment'].includes(i.field) || /[,;]|\b(?:but|only|just|instead)\b/i.test(text)) return ''
  const name = NO.test(text) ? text.replace(NO, '') : NOT_NEEDED.test(text) ? text.replace(NOT_NEEDED, '') : ''
  return name && name[0]!.toUpperCase() + name.slice(1)
}

/** What the client said they do not want. */
export const notIncluded = (items: Item[]) => items.map(refusedName).filter(Boolean)

/** Deliverables come from Confirmed lines only. */
export const deliverables = (items: Item[]) =>
  items.filter(i => i.status === 'confirmed' && i.value.trim() && ['purpose', 'pages', 'features', 'payment'].includes(i.field) && !refusedName(i))

const line = (i: Item) => `- ${i.label.trim() ? `${i.label.trim()}: ` : ''}${i.value.trim()}${i.edited ? ' (edited by us)' : i.quote ? ` [client ${i.from ? 'replied' : 'wrote'}: "${i.quote}"]` : ''}`

const asked = (b: Pick<Brief, 'questions'>) => b.questions.map(q => q.text.trim()).filter(Boolean)

/** The brief as plain text, ready to paste into an email or chat. */
export function briefText(b: Pick<Brief, 'items' | 'questions'>, title: string): string {
  const part = (head: string, lines: string[]) => lines.length ? [head, ...lines, ''] : []
  // A line the person emptied is not a detail any more. If it still has a name, it is to be confirmed.
  const empty = (i: Item) => !i.value.trim()
  const by = (s: Item['status']) => b.items.filter(i => i.status === s && !empty(i))
  const open = b.items.filter(i => i.status === 'missing' || empty(i)).map(i => i.label.trim()).filter(Boolean)
  return [
    `DRAFT BRIEF: ${title}`, '',
    ...part('CONFIRMED', by('confirmed').map(line)),
    ...part('UNCLEAR', by('unclear').map(line)),
    ...part('MISSING', open.map(name => `- ${name}: to be confirmed`)),
    ...part('DELIVERABLES CHECKLIST (confirmed only)', deliverables(b.items).map(i => `[ ] ${i.value}`)),
    ...part('NOT INCLUDED (the client does not want these)', notIncluded(b.items).map(name => `- ${name}`)),
    ...part('QUESTIONS FOR THE CLIENT', asked(b).map((q, n) => `${n + 1}. ${q}`)),
    'This is a draft for review, not an agreement.',
  ].join('\n')
}

export const questionsText = (b: Pick<Brief, 'questions'>) =>
  ['Hi! Before I give you a price and a date, could you please help me with these?', '', ...asked(b).map((q, n) => `${n + 1}. ${q}`), '', 'Thank you!'].join('\n')
