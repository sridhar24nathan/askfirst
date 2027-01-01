// The example on the first page. The sorting below is what AskFirst really returned for this message.
export type Kind = 'confirmed' | 'unclear' | 'missing'
interface Part { text: string; kind?: Kind }

export const LINES: Part[][] = [
  [{ text: 'Hi, we need a ' }, { text: 'modern', kind: 'unclear' }],
  [{ text: 'website for our bakery', kind: 'confirmed' }, { text: '.' }],
  [{ text: 'It should have an' }],
  [{ text: 'online order form', kind: 'confirmed' }, { text: '.' }],
  [{ text: 'Something like' }],
  [{ text: 'my cousin\u2019s shop', kind: 'unclear' }, { text: '.' }],
  [{ text: 'Need it quickly', kind: 'unclear' }, { text: ', thanks!' }],
]
export const GROUPS: Record<Kind, { title: string; items: string[] }> = {
  confirmed: { title: 'Confirmed', items: ['website for our bakery', 'online order form'] },
  unclear: { title: 'Unclear', items: ['modern', 'my cousin\u2019s shop', 'Need it quickly'] },
  missing: { title: 'Missing', items: ['Budget', 'How many pages', 'Text and photos', 'Rounds of changes'] },
}
export const QUESTIONS = [
  'Should customers pay online, or only place an order or booking?',
  'When do you need the website finished?',
  'What budget range do you have in mind?',
  'Who will give the text, photos and logo?',
]
