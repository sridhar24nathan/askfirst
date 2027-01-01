import { describe, expect, it } from 'vitest'
import { loadDrafts, searchDrafts, type Draft } from '../web/src/drafts.ts'

const draft = (id: string, title: string, message: string, value = ''): Draft => ({
  id, title, at: 0,
  brief: { message, projectType: 'other', questions: [], unused: [], rejected: [], sentenceCount: 1, items: [{ id: 'i1', field: 'other', label: 'Budget', value, status: 'confirmed', quote: '', start: null, end: null, reason: '' }] },
})
const list = [draft('a', 'Bakery website', 'Need an online order form'), draft('b', 'Gym logo', 'Black and yellow', 'Rs. 4000')]

describe('history', () => {
  it('searches titles, messages and lines, and needs every word', () => {
    const ids = (q: string) => searchDrafts(list, q).map(d => d.id)
    expect(ids('  ')).toEqual(['a', 'b'])
    expect(ids('BAKERY order')).toEqual(['a'])
    expect(ids('4000')).toEqual(['b'])
    expect(ids('bakery yellow')).toEqual([])
  })
  it('starts empty when storage is missing or damaged', () => {
    expect(loadDrafts()).toEqual([])
    globalThis.localStorage = { getItem: () => '{broken' } as unknown as Storage
    expect(loadDrafts()).toEqual([])
  })
})
