import { describe, expect, it } from 'vitest'
import { findQuote, findUnused, splitSentences } from '../server/text.ts'
import { findVague } from '../server/vague.ts'

const words = (t: string) => findVague(t).map(v => v.word.toLowerCase())

describe('findQuote', () => {
  const m = 'Hi, we  need an Online Order form.\nLike my cousin\u2019s shop.'
  it('ignores spacing, capitals and curly quotes, and points at the original text', () => {
    const q = findQuote(m, 'online order form')!
    expect(m.slice(q.start, q.end)).toBe('Online Order form')
    const c = findQuote(m, "my cousin's shop")!
    expect(m.slice(c.start, c.end)).toBe('my cousin\u2019s shop')
    expect(findQuote(m, 'we need an')).not.toBeNull()
  })
  it('refuses words that are not there, parts of words, and empty quotes', () => {
    expect(findQuote(m, '5 pages')).toBeNull()
    expect(findQuote('We start soon', 'art')).toBeNull()
    expect(findQuote('Rs. 15000', '5000')).toBeNull()
    expect(findQuote(m, '')).toBeNull()
    expect(findQuote(m, ' ... ')).toBeNull()
  })
  it('works for Tamil and Hindi text', () => {
    expect(findQuote('எனக்கு வலைத்தளம் வேண்டும்', 'வலைத்தளம்')).not.toBeNull()
    expect(findQuote('मुझे वेबसाइट चाहिए।', 'वेबसाइट')).not.toBeNull()
  })
})

describe('splitSentences', () => {
  it('does not split prices, short forms, times or links', () => {
    expect(splitSentences('Budget is Rs. 5000. Call at 5.30 pm. See www.abc.in/x?y=1 please').map(s => s.text))
      .toEqual(['Budget is Rs. 5000.', 'Call at 5.30 pm.', 'See www.abc.in/x?y=1 please'])
  })
  it('splits lines and keeps correct positions', () => {
    const t = '- 5 pages\n\n- Blue colour!  Thanks'
    for (const s of splitSentences(t)) expect(t.slice(s.start, s.end)).toBe(s.text)
    expect(splitSentences(t)).toHaveLength(3)
  })
  it('returns nothing for only symbols', () => expect(splitSentences(' ... !!! ')).toEqual([]))
})

describe('findUnused', () => {
  const t = 'Hello sir, good morning! We need a logo. My shop has two doors. Thank you so much.'
  it('lists skipped sentences but not greetings or thanks', () => {
    expect(findUnused(t, [findQuote(t, 'a logo')!]).map(s => s.text)).toEqual(['My shop has two doors.'])
  })
})

describe('findVague', () => {
  it('finds vague words', () => {
    expect(words('A modern, user friendly site ASAP and cheap')).toEqual(['modern', 'user friendly', 'asap', 'cheap'])
    expect(words('ready in a few days')).toEqual(['in a few days'])
  })
  it('skips words that are not about the project', () => {
    expect(words('Nice to meet you. Quick question about my fast food and cleaning shop')).toEqual([])
  })
})
