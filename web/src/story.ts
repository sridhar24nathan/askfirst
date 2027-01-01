import type { Kind, Piece } from './scene.ts'

// The example on the first page. The sorting below is what AskFirst really returned for this message.
export const MESSAGE = 'Hi, we need a modern\nwebsite for our bakery.\nIt should have an\nonline order form.\nSomething like\nmy cousin\u2019s shop.\nNeed it quickly, thanks!'
export const GROUPS: Record<Kind, { title: string; items: string[] }> = {
  confirmed: { title: 'Confirmed', items: ['website for our bakery', 'online order form'] },
  unclear: { title: 'Unclear', items: ['modern', 'my cousin\u2019s shop', 'Need it quickly'] },
  missing: { title: 'Missing', items: ['Budget', 'How many pages', 'Text and photos', 'Rounds of changes'] },
}
export const PIECES: Piece[] = (Object.keys(GROUPS) as Kind[]).flatMap(kind => GROUPS[kind].items.map(text => {
  const start = MESSAGE.indexOf(text)
  return { id: text, text, kind, ...(kind !== 'missing' && { start, end: start + text.length }) }
}))
export const QUESTIONS = [
  'Should customers pay online, or only place an order or booking?',
  'When do you need the website finished?',
  'What budget range do you have in mind?',
  'Who will give the text, photos and logo?',
]
