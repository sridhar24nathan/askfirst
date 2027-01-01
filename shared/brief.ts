import type { Brief, Item } from './types.ts'

/** Deliverables come from Confirmed lines only. */
export const deliverables = (items: Item[]) =>
  items.filter(i => i.status === 'confirmed' && ['purpose', 'pages', 'features', 'payment'].includes(i.field))

const line = (i: Item) => `- ${i.label}: ${i.value}${i.edited ? ' (edited by us)' : i.quote ? ` [client wrote: "${i.quote}"]` : ''}`

/** The brief as plain text, ready to paste into an email or chat. */
export function briefText(b: Pick<Brief, 'items' | 'questions'>, title: string): string {
  const part = (head: string, lines: string[]) => lines.length ? [head, ...lines, ''] : []
  const by = (s: Item['status']) => b.items.filter(i => i.status === s)
  return [
    `DRAFT BRIEF: ${title}`, '',
    ...part('CONFIRMED', by('confirmed').map(line)),
    ...part('UNCLEAR', by('unclear').map(line)),
    ...part('MISSING', by('missing').map(i => `- ${i.label}: to be confirmed`)),
    ...part('DELIVERABLES CHECKLIST (confirmed only)', deliverables(b.items).map(i => `[ ] ${i.value}`)),
    ...part('QUESTIONS FOR THE CLIENT', b.questions.map((q, n) => `${n + 1}. ${q.text}`)),
    'This is a draft for review, not an agreement.',
  ].join('\n')
}

export const questionsText = (b: Pick<Brief, 'questions'>) =>
  ['Hi! Before I give you a price and a date, could you please help me with these?', '', ...b.questions.map((q, n) => `${n + 1}. ${q.text}`), '', 'Thank you!'].join('\n')
