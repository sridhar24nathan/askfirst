import { DIFFERS, isConflict, ONE_ANSWER, TWO_ANSWERS } from './brief.ts'
import { contentPartsAsk, contentPartsLine, otherPart } from './content.ts'
import { givesCount, givesNames, isNamesLine, needsPageNames, PAGE_NAMES_ASK, pageCounts, pageNamesLine } from './pages.ts'
import type { Brief, Item, OpenPoint, Question, Reply } from './types.ts'

/** The lines a reply may answer, with the question as the client saw it. */
export const openPoints = (b: Brief): OpenPoint[] =>
  b.items.filter(i => i.status !== 'confirmed').slice(0, 60).map(i => {
    const n = b.questions.findIndex(q => q.itemId === i.id)
    return { id: i.id, field: i.field, topic: i.label.slice(0, 100), question: b.questions[n]?.text.slice(0, 400) ?? '', number: n < 0 ? null : n + 1, clientWords: i.quote.slice(0, 4000) }
  })

/** "Rs. 15,000" gives "15000", "20 January" gives "20 jan". */
const facts = (i: Item) => {
  const t = `${i.value} ${i.edited ? '' : i.quote}`.toLowerCase().replace(/(\d),(?=\d)/g, '$1')
  if (i.field === 'pages') return pageCounts(t)
  return t.match(/\d+|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)(?=[a-z]*\b)/g) ?? []
}
const sameFacts = (a: string[], b: string[]) => a.every(x => b.includes(x)) || b.every(x => a.includes(x))
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** Joins what a reply says to the brief. Nothing Confirmed is replaced without asking. */
export function mergeReply(brief: Brief, text: string, reply: Reply, at: number, newId: () => string): Brief {
  const from = (brief.replies?.length ?? 0) + 1
  let items = [...brief.items]
  let questions = [...brief.questions]
  const asks = (itemId: string, q: Question | undefined, own?: string) => {
    questions = questions.filter(x => x.itemId !== itemId)
    const words = own ?? q?.text
    if (words) questions.push({ id: newId(), itemId, text: words })
  }
  const filled = new Set<string>()
  for (const { answers, ...r } of reply.items) {
    const question = reply.questions.find(q => q.itemId === r.id)
    const counted = givesCount(r) ? items.find(i => i.status === 'confirmed' && givesCount(i)) : undefined
    // "5 pages" says how many, so it cannot fill the line that asks which pages.
    const wrongLine = (i: Item) => isNamesLine(i) && givesCount(r) && (!givesNames(r) || (!!counted && !sameFacts(facts(counted), facts(r))))
    const open = (i: Item) => i.status !== 'confirmed' && !filled.has(i.id) && !wrongLine(i) && !otherPart(i, r)
    const target = items.find(i => i.id === answers && open(i))
      ?? (answers && filled.has(answers) ? undefined : items.find(i => i.field === r.field && open(i) && (i.status === 'missing' || (ONE_ANSWER.includes(r.field) && r.status === 'confirmed'))))
    if (target) {
      filled.add(target.id)
      const before = target.quote && !target.edited ? { quote: target.quote, start: target.start, end: target.end, from: target.from } : undefined
      const { edited: _e, earlier: _p, ...kept } = target
      items[items.indexOf(target)] = { ...kept, value: r.value, status: r.status, quote: r.quote, start: r.start, end: r.end, reason: r.reason, from, ...(before && { earlier: before }) }
      asks(target.id, r.status === 'unclear' ? question : undefined)
      // The client chose, so the other answer from the first message is settled too.
      if (r.status === 'confirmed' && target.reason === TWO_ANSWERS) {
        const gone = items.filter(i => i.id !== target.id && i.field === target.field && i.status === 'unclear' && i.reason === TWO_ANSWERS).map(i => i.id)
        items = items.filter(i => !gone.includes(i.id))
        questions = questions.filter(q => !gone.includes(q.itemId))
      }
      continue
    }
    const known = ONE_ANSWER.includes(r.field) ? items.find(i => i.field === r.field && i.status === 'confirmed' && facts(i).length && facts(r).length) : undefined
    if (known) {
      if (sameFacts(facts(known), facts(r))) continue
      const old = known.edited || !known.quote ? known.value : known.quote
      const { edited: _e, ...kept } = known
      items[items.indexOf(known)] = { ...kept, value: r.value, status: 'unclear', quote: r.quote, start: r.start, end: r.end, from,
        reason: `${DIFFERS} \u201c${old}\u201d.`, ...(!known.edited && known.quote && { earlier: { quote: known.quote, start: known.start, end: known.end, from: known.from } }) }
      asks(known.id, undefined, `Before, we had \u201c${old}\u201d. Now you wrote \u201c${r.quote.replace(/[\s.,!;]+$/, '')}\u201d. Which one is right?`)
      filled.add(known.id)
      continue
    }
    if (items.some(i => i.field === r.field && same(i.value, r.value))) continue
    const id = newId()
    items.push({ ...r, id, from })
    if (r.status === 'unclear') asks(id, question)
  }
  if (brief.projectType === 'website' && reply.items.some(i => i.field === 'pages') && needsPageNames(items, text)) {
    const id = newId()
    items.push(pageNamesLine(id))
    questions.push({ id: newId(), itemId: id, text: PAGE_NAMES_ASK })
  }
  if (brief.projectType === 'website' && reply.items.some(i => i.field === 'content')) {
    const parts = contentPartsLine(items, [brief.message, ...(brief.replies ?? []).map(r => r.text), text].join('\n'), newId())
    if (parts) { items.push(parts); questions.push({ id: newId(), itemId: parts.id, text: contentPartsAsk(parts) }) }
  }
  // Conflicts first: nobody can give a price or a date before these are settled.
  const first = (q: Question) => { const i = items.find(x => x.id === q.itemId); return i && isConflict(i) ? ONE_ANSWER.indexOf(i.field) : ONE_ANSWER.length }
  questions.sort((a, b) => first(a) - first(b))
  const order = { confirmed: 0, unclear: 1, missing: 2 }
  return {
    ...brief, items: items.sort((a, b) => order[a.status] - order[b.status]),
    questions, replies: [...(brief.replies ?? []), { text: text.normalize('NFC'), at }],
    unused: [...brief.unused, ...reply.unused.map(u => ({ ...u, from }))],
    rejected: [...brief.rejected, ...reply.rejected], sentenceCount: brief.sentenceCount + reply.sentenceCount,
  }
}
