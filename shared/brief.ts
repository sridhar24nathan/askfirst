import type { Brief, Item } from './types.ts'

/** Deliverables come from Confirmed lines only. */
export const deliverables = (items: Item[]) =>
  items.filter(i => i.status === 'confirmed' && i.value.trim() && ['purpose', 'pages', 'features', 'payment'].includes(i.field))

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
    ...part('QUESTIONS FOR THE CLIENT', asked(b).map((q, n) => `${n + 1}. ${q}`)),
    'This is a draft for review, not an agreement.',
  ].join('\n')
}

export const questionsText = (b: Pick<Brief, 'questions'>) =>
  ['Hi! Before I give you a price and a date, could you please help me with these?', '', ...asked(b).map((q, n) => `${n + 1}. ${q}`), '', 'Thank you!'].join('\n')
