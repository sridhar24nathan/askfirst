import { describe, expect, it } from 'vitest'
import { bringBack, changes, MAX_VERSIONS, step, timeline } from '../shared/history.ts'
import { mergeReply, openPoints } from '../shared/merge.ts'
import type { Brief, Field, Item, OpenPoint, Reply, Status } from '../shared/types.ts'
import type { AI, ReplyResult } from '../server/ai.ts'
import { briefPdf } from '../server/pdf.ts'
import { readReply } from '../server/pipeline.ts'

const item = (id: string, field: Field, status: Status, value = '', quote = '', more: Partial<Item> = {}): Item =>
  ({ id, field, label: field, value, status, quote, start: quote ? 0 : null, end: quote ? quote.length : null, reason: '', ...more })
const brief = (...items: Item[]): Brief => ({
  message: 'modern site', projectType: 'website', items, unused: [], rejected: [], sentenceCount: 1,
  questions: items.filter(i => i.status !== 'confirmed').map(i => ({ id: `q-${i.id}`, itemId: i.id, text: `What about ${i.field}?` })),
})
const reply = (...items: (Item & { answers?: string })[]): Reply => ({ items, questions: [], unused: [], rejected: [], sentenceCount: 1 })
let n = 0
const merge = (b: Brief, r: Reply, text = 'reply') => mergeReply(b, text, r, 5, () => `n${++n}`)

describe('mergeReply', () => {
  it('turns Missing and Unclear lines into Confirmed, with the reply\u2019s quote', () => {
    const b = brief(item('a', 'budget', 'missing'), item('b', 'design', 'unclear', 'Modern', 'modern'))
    const after = merge(b, reply(item('r1', 'budget', 'confirmed', 'Rs. 15,000', '15,000', { answers: 'a' } as object), item('r2', 'design', 'confirmed', 'White and clean', 'white, clean', { answers: 'b' } as object)))
    expect(after.items).toHaveLength(2)
    expect(after.items.find(i => i.id === 'a')).toMatchObject({ status: 'confirmed', quote: '15,000', from: 1 })
    expect(after.items.find(i => i.id === 'b')).toMatchObject({ status: 'confirmed', from: 1, earlier: { quote: 'modern' } })
    expect(after.questions).toEqual([])
    expect(after.replies).toEqual([{ text: 'reply', at: 5 }])
    expect(after.items.some(i => 'answers' in i)).toBe(false)
  })
  it('keeps an unclear answer Unclear and asks again', () => {
    const r = { ...reply(item('r1', 'budget', 'unclear', 'Low', 'low', { answers: 'a' } as object)), questions: [{ id: 'x', itemId: 'r1', text: 'How much is low?' }] }
    const after = merge(brief(item('a', 'budget', 'missing')), r)
    expect(after.items[0]).toMatchObject({ id: 'a', status: 'unclear' })
    expect(after.questions).toMatchObject([{ itemId: 'a', text: 'How much is low?' }])
  })
  it('never replaces a Confirmed line silently: a different budget becomes Unclear with both quotes', () => {
    const after = merge(brief(item('a', 'budget', 'confirmed', 'Rs. 10,000', 'Rs. 10,000')), reply(item('r1', 'budget', 'confirmed', 'Rs. 15000', '15000')))
    expect(after.items).toHaveLength(1)
    expect(after.items[0]).toMatchObject({ status: 'unclear', quote: '15000', earlier: { quote: 'Rs. 10,000' } })
    expect(after.questions[0]!.text).toMatch(/10,000.*15000/)
  })
  it('does not repeat what the brief already has', () => {
    const b = brief(item('a', 'budget', 'confirmed', 'Rs. 10,000', 'Rs. 10,000'), item('b', 'features', 'confirmed', 'Gallery', 'gallery'))
    const after = merge(b, reply(item('r1', 'budget', 'confirmed', 'Rs. 10000', '10000'), item('r2', 'features', 'confirmed', 'gallery', 'gallery')))
    expect(after.items).toEqual(b.items)
  })
  it('adds new details, and a second answer to one question, as new lines', () => {
    const a = { answers: 'a' } as object
    const after = merge(brief(item('a', 'content', 'missing')), reply(item('r1', 'content', 'confirmed', 'Client gives photos', 'photos', a), item('r2', 'content', 'confirmed', 'You write text', 'text', a), item('r3', 'features', 'confirmed', 'Chat', 'chat')))
    expect(after.items.map(i => i.value)).toEqual(['Client gives photos', 'You write text', 'Chat'])
    expect(new Set(after.items.map(i => i.id)).size).toBe(3)
  })
  it('keeps the person\u2019s own confirmed line, and numbers the questions as the client saw them', () => {
    const b = brief(item('a', 'features', 'confirmed', 'My words', '', { edited: true }), item('b', 'budget', 'missing'), item('c', 'pages', 'missing'))
    expect(openPoints(b).map(p => [p.id, p.number])).toEqual([['b', 1], ['c', 2]])
    expect(merge(b, reply(item('r1', 'features', 'confirmed', 'Chat', 'chat'))).items[0]).toMatchObject({ value: 'My words', edited: true })
  })
})

describe('readReply', () => {
  const open: OpenPoint[] = [{ id: 'd', field: 'deadline', topic: 'Deadline', question: 'When do you need it?', number: 1, clientWords: '' }]
  const raw = (o: Partial<ReplyResult['items'][number]>): ReplyResult['items'][number] => ({ field: 'deadline', label: 'Deadline', quote: '', value: '', clear: true, whyUnclear: '', answers: '', ...o })
  const claims: unknown[] = []
  const ai = (...items: ReplyResult['items']): AI => ({
    extract: async () => { throw new Error('not used') }, reply: async () => ({ items }),
    check: async c => { claims.push(...c); return { results: c.map(x => ({ id: x.id, verdict: 'says_this', reason: '' })) } },
    ask: async p => ({ questions: p.map(x => ({ id: x.id, question: 'Which day?' })) }),
  })
  it('accepts a short answer, and shows the checker our question', async () => {
    const r = await readReply(ai(raw({ quote: '20 January', value: '20 January', answers: 'd' })), '1. 20 January', open, 'website')
    expect(r.items[0]).toMatchObject({ status: 'confirmed', quote: '20 January', answers: 'd' })
    expect(claims.at(-1)).toMatchObject({ question: 'When do you need it?' })
    expect(r.unused).toEqual([])
  })
  it('never turns a "no" into a "yes"', async () => {
    const pay: OpenPoint[] = [{ id: 'p', field: 'payment', topic: 'Online payment', question: 'Should customers pay online?', number: 1, clientWords: '' }]
    const one = async (quote: string, value: string) => (await readReply(ai(raw({ field: 'payment', label: 'Online payment', quote, value, answers: 'p' })), quote, pay, 'website')).items[0]!
    for (const q of ['Online payment venam', 'ஆன்லைன் பேமெண்ட் வேண்டாம்', 'online payment nahi chahiye', 'ऑनलाइन पेमेंट नहीं चाहिए'])
      expect(await one(q, 'Online payment wanted')).toMatchObject({ status: 'confirmed', value: 'No online payment' })
    expect(await one('no', 'Online payment wanted')).toMatchObject({ status: 'unclear' })
    expect(await one('no', 'No online payment')).toMatchObject({ status: 'confirmed' })
    expect(await one('you decide', 'Builder decides')).toMatchObject({ status: 'unclear' })
  })
  it('does not take one extra page as the list of pages', async () => {
    const pages: OpenPoint[] = [{ id: 'g', field: 'pages', topic: 'Pages', question: 'Which pages?', number: 1, clientWords: '' }]
    const r = await readReply(ai(raw({ field: 'pages', quote: 'a page in Tamil', value: 'Tamil page', answers: 'g' })), 'Also a page in Tamil', pages, 'website')
    expect(r.items[0]).toMatchObject({ field: 'features' })
    expect(r.items[0]!.answers).toBeUndefined()
  })
  it('uses the number in front of an answer when the AI did not connect them', async () => {
    const r = await readReply(ai(raw({ field: 'design', quote: 'White', value: 'White' }), raw({ field: 'features', quote: 'a chat button', value: 'Chat' })), '1. White. Also a chat button', open, 'website')
    expect(r.items.map(i => i.answers)).toEqual(['d', undefined])
  })
  it('removes a quote that is not in the reply, even if it is in our question', async () => {
    const r = await readReply(ai(raw({ quote: 'When do you need it', value: '5 May', answers: 'd' })), 'ok thanks', open, 'website')
    expect(r.items).toEqual([])
    expect(r.rejected).toHaveLength(1)
  })
  it('keeps vague answers Unclear and ignores an id we never sent', async () => {
    const r = await readReply(ai(raw({ quote: 'soon', value: 'Soon', answers: 'zzz' })), 'soon please', open, 'website')
    expect(r.items[0]).toMatchObject({ status: 'unclear' })
    expect(r.items[0]!.answers).toBeUndefined()
  })
})

describe('version history', () => {
  const a = brief(item('a', 'budget', 'missing'))
  const b = { ...a, items: [item('a', 'budget', 'confirmed', 'Rs. 5000')] }
  it('keeps the first brief, and joins edits made close together', () => {
    const one = step(a, b, 'Your edits', 1000, 1)
    expect(one.versions).toMatchObject([{ name: 'First brief', at: 1, items: a.items }])
    expect(step(one, { ...one, items: [] }, 'Your edits', 2000, 1).versions).toHaveLength(1)
    expect(step(one, { ...one, items: [] }, 'Your edits', 2_000_000, 1).versions).toHaveLength(2)
    expect(timeline(one, 1).map(v => [v.name, v.current, v.changes.length])).toEqual([['Your edits', true, 1], ['First brief', false, 0]])
  })
  it('brings a version back and can go forward again', () => {
    const one = step(a, b, 'Your edits', 1000, 1)
    const back = bringBack(one, one.versions![0]!, 3000, 1)
    expect(back.items).toEqual(a.items)
    expect(bringBack(back, back.versions![1]!, 4000, 1).items).toEqual(b.items)
  })
  it('keeps a limited number, never dropping the first, and stays small enough for an account', () => {
    let x: Brief = a
    for (let i = 0; i < 30; i++) x = step(x, { ...x, items: [item('a', 'budget', 'confirmed', `${i}`)] }, `Reply ${i}`, i + 2, 1)
    expect(x.versions).toHaveLength(MAX_VERSIONS)
    expect(x.versions![0]!.name).toBe('First brief')
    for (let i = 0; i < 9; i++) x = step(x, { ...x, items: [item('a', 'budget', 'confirmed', 'x'.repeat(40_000))] }, `Big ${i}`, i + 90, 1)
    expect(JSON.stringify(x).length).toBeLessThan(195_000)
    expect(x.versions![0]!.name).toBe('First brief')
  })
  it('lists added, removed and changed lines', () => {
    expect(changes([item('a', 'budget', 'missing'), item('b', 'pages', 'missing')], [item('a', 'budget', 'confirmed', '5'), item('c', 'other', 'unclear', 'z')]).map(c => c.kind)).toEqual(['changed', 'added', 'removed'])
  })
})

describe('PDF', () => {
  it('draws English, Tamil, Hindi and emoji, and long briefs on more pages', async () => {
    const items = Array.from({ length: 60 }, (_, i) => item(`${i}`, 'features', i % 3 ? 'confirmed' : 'unclear', `Line ${i} \u{1F382}`, 'எங்கள் கடை हमारी दुकान \u20b95000 ಕನ್ನಡ'))
    const pdf = await briefPdf({ title: 'Bakery', items, questions: [{ id: 'q', itemId: '0', text: 'When?' }] })
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-')
    expect(pdf.toString('latin1').match(/\/Type \/Page\b(?!s)/g)!.length).toBeGreaterThan(2)
  })
  it('works for an empty brief', async () => {
    expect((await briefPdf({ title: 'Empty', items: [], questions: [] })).length).toBeGreaterThan(500)
  })
})
