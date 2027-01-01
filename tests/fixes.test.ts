import { describe, expect, it } from 'vitest'
import { briefText, deliverables, notIncluded } from '../shared/brief.ts'
import { mergeReply } from '../shared/merge.ts'
import { needsPageNames, pageCounts } from '../shared/pages.ts'
import type { Field, Item, Reply, Status } from '../shared/types.ts'
import type { AI, ExtractionResult } from '../server/ai.ts'
import { makeBrief } from '../server/pipeline.ts'

type Raw = ExtractionResult['items'][number]
const raw = (field: Field, quote: string, value = quote): Raw => ({ field, quote, value, clear: true, label: field, whyUnclear: '' })
const ai = (items: Raw[]): AI => ({
  extract: async () => ({ projectType: 'website', items }), reply: async () => ({ items: [] }),
  check: async c => ({ results: c.map(x => ({ id: x.id, verdict: 'says_this', reason: '' })) }),
  ask: async p => ({ questions: p.map(x => ({ id: x.id, question: `What about ${x.topic}?` })) }),
})
const item = (id: string, field: Field, status: Status, value: string, quote = value, more: Partial<Item> = {}): Item => ({ id, field, label: field, value, status, quote, start: 0, end: quote.length, reason: '', ...more })
const reply = (...items: Item[]): Reply => ({ items, questions: [], unused: [], rejected: [], sentenceCount: 1 })
let n = 0
const merge = (b: Awaited<ReturnType<typeof makeBrief>>, text: string, ...items: Item[]) => mergeReply(b, text, reply(...items), 1, () => `n${++n}`)

const THREE = 'I need a modern three-page website for my bakery. Budget Rs. 15,000. Need it ASAP.'
const three = () => makeBrief(ai([raw('purpose', 'website for my bakery'), raw('pages', 'three-page website', 'Three pages'), raw('budget', 'Budget Rs. 15,000', 'Rs. 15,000')]), THREE)

describe('page names', () => {
  it('reads counts in words, digits, Tamil and Hindi', () => {
    expect(['three-page website', '5 pages', '4 main pages', '5 பக்க இணையதளம்', '6 पेज की'].flatMap(pageCounts)).toEqual(['3', '5', '4', '5', '6'])
    expect(['one page', 'two more pages', 'the first page', '3 pagers'].flatMap(pageCounts)).toEqual([])
  })
  it('asks which pages when only the number is given', async () => {
    const b = await three()
    const line = b.items.find(i => i.label === 'Page names')!
    expect(line).toMatchObject({ field: 'pages', status: 'missing' })
    expect(b.items.find(i => i.value === 'Three pages')?.status).toBe('confirmed')
    expect(b.questions.find(q => q.itemId === line.id)?.text).toMatch(/^Which pages/)
  })
  it('does not ask when the pages are named, exist already, or there is one', () => {
    const ask = (quote: string, text: string) => needsPageNames([item('a', 'pages', 'confirmed', quote)], text)
    expect(ask('5 pages', '5 pages: Home, About, Doctors, Fees and Contact.')).toBe(false)
    expect(ask('3 pages', 'I need 3 pages, home about and contact')).toBe(false)
    expect(ask('12 pages', 'Keep all 12 pages.')).toBe(false)
    expect(ask('1 page', 'I need 1 page.')).toBe(false)
    expect(ask('3 pages', 'I need 3 pages with a contact form')).toBe(true)
    expect(needsPageNames([item('a', 'pages', 'confirmed', '3 pages'), item('b', 'pages', 'confirmed', 'Home, Menu, Contact')], '')).toBe(false)
  })
  it('fills the names from a reply, but never with a number', async () => {
    const b = await three(), id = b.items.find(i => i.label === 'Page names')!.id
    const named = merge(b, 'Home, Menu and Contact', item('r', 'pages', 'confirmed', 'Home, Menu, Contact', 'Home, Menu and Contact', { answers: id } as object))
    expect(named.items.find(i => i.id === id)).toMatchObject({ status: 'confirmed', value: 'Home, Menu, Contact' })
    const same = merge(b, '3 pages', item('r', 'pages', 'confirmed', '3 pages', '3 pages', { answers: id } as object))
    expect(same.items.find(i => i.id === id)?.status).toBe('missing')
    const other = merge(b, '5 pages', item('r', 'pages', 'confirmed', '5 pages', '5 pages', { answers: id } as object))
    expect(other.items.find(i => i.id === id)?.status).toBe('missing')
    expect(other.items.find(i => i.value === '5 pages')?.status).toBe('unclear')
    expect(other.questions[0]!.text).toMatch(/three-page website.*5 pages/)
  })
  it('asks for names after a reply that gives only the number', async () => {
    const b = await makeBrief(ai([raw('purpose', 'a website')]), 'I need a website.')
    const after = merge(b, '4 pages', item('r', 'pages', 'confirmed', '4 pages'))
    expect(after.items.filter(i => i.field === 'pages').map(i => i.status)).toEqual(['confirmed', 'missing'])
    expect(after.questions.at(-1)!.text).toMatch(/^Which pages/)
  })
})

describe('conflicts are asked first', () => {
  it('in the first message, with one question for both answers', async () => {
    const b = await makeBrief(ai([raw('purpose', 'a website'), raw('budget', 'Rs. 5000'), raw('budget', '20000 max'), raw('pages', 'three pages'), raw('pages', '5 pages')]), 'I need a website. Budget Rs. 5000. Actually 20000 max. Make three pages. No, 5 pages.')
    expect(b.questions.slice(0, 2).map(q => q.text)).toEqual(['You wrote \u201cRs. 5000\u201d and \u201c20000 max\u201d. Which one is right?', 'You wrote \u201cthree pages\u201d and \u201c5 pages\u201d. Which one is right?'])
    expect(b.questions.filter(q => /Rs\. 5000|budget/i.test(q.text))).toHaveLength(1)
    const after = merge(b, '20000', item('r', 'budget', 'confirmed', '20000', '20000', { answers: b.questions[0]!.itemId } as object))
    expect(after.items.filter(i => i.field === 'budget').map(i => [i.status, i.value])).toEqual([['confirmed', '20000']])
  })
  it('after a reply that changes the budget', async () => {
    const after = merge(await three(), 'Budget is 20000', item('r', 'budget', 'confirmed', '20000', 'Budget is 20000'))
    expect(after.questions[0]!.text).toMatch(/15,000.*20000/)
  })
})

describe('not included', () => {
  const items = [
    item('a', 'purpose', 'confirmed', 'Website for a bakery'), item('b', 'payment', 'confirmed', 'No online payment'), item('c', 'features', 'confirmed', 'Not wanted: blog'),
    item('d', 'features', 'confirmed', 'Delivery not needed'), item('e', 'features', 'confirmed', 'No limit on photos'), item('f', 'payment', 'confirmed', 'No online payment, only cash'),
    item('g', 'features', 'unclear', 'No chat'), item('h', 'features', 'confirmed', 'Notice board'), item('i', 'payment', 'confirmed', 'Do not need online payment'),
  ]
  it('keeps refused things out of the checklist, and keeps lines that also ask for something', () => {
    expect(notIncluded(items)).toEqual(['Online payment', 'Blog', 'Delivery', 'Online payment'])
    expect(deliverables(items).map(i => i.id)).toEqual(['a', 'e', 'f', 'h'])
  })
  it('shows them apart in the copied text', () => {
    const text = briefText({ items, questions: [] }, 'Bakery')
    expect(text).toMatch(/NOT INCLUDED[^\n]*\n- Online payment\n- Blog\n- Delivery/)
    expect(text).not.toContain('[ ] No online payment\n')
  })
})
