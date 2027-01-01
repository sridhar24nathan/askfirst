import { MAX_QUESTIONS, type Brief, type Field, type Item, type ProjectType, type Question, type Rejected } from '../shared/types.ts'
import type { AI, ExtractionResult } from './ai.ts'
import { describe, fieldRank, findGaps, plainQuestion } from './decisions.ts'
import { findQuote, findUnused, splitSentences } from './text.ts'
import { findVague, isConcrete, isOrderToAI, withoutVague } from './vague.ts'

/** Fields with one answer. Two different answers mean we must ask. */
const ONE_ANSWER: Field[] = ['budget', 'deadline', 'pages']

const tidy = (s: string, max: number) => s.replace(/\s+/g, ' ').trim().slice(0, max)

/** Starts a line with a capital, but leaves names such as "iPhone" alone. */
const capital = (s: string) => /^\p{Ll}+(?![\p{L}])/u.test(s) ? s[0]!.toUpperCase() + s.slice(1) : s

/** Gate 1 (do the words exist?) and gate 3 (are the words vague?). */
function applyCodeChecks(message: string, raw: ExtractionResult['items']) {
  const items: Item[] = []
  const rejected: Rejected[] = []
  const orders = splitSentences(message).filter(s => isOrderToAI(s.text))
  for (const r of raw.slice(0, 40)) {
    const label = tidy(r.label, 60) || 'Detail', value = tidy(r.value, 200) || tidy(r.quote, 200)
    const found = findQuote(message, r.quote)
    if (!found) { rejected.push({ label, value, quote: tidy(r.quote, 200) }); continue }
    let { start, end } = found
    let quote = message.slice(start, end)
    let status: Item['status'] = r.clear ? 'confirmed' : 'unclear'
    let reason = r.clear ? 'The client wrote this.' : tidy(r.whyUnclear, 200) || 'This can mean different things.'

    const vague = findVague(quote)
    const dated = (r.field === 'deadline' || r.field === 'budget') && isConcrete(quote)
    let shown = value
    if (r.clear && vague.length && !dated) {
      // "Build a modern website quickly": "website" is clear. "modern" and "quickly" get their own Unclear lines below.
      const aboutStyle = r.field === 'design' || r.field === 'deadline' || r.field === 'budget'
      const clear = aboutStyle ? null : withoutVague(value)
      if (clear) {
        shown = clear
        // Drop leading vague words from the quote too: "clean and elegant website" becomes "website".
        for (let v = findVague(quote)[0]; v?.start === 0 && /^\s+\S+\s+\S/.test(quote.slice(v.end)); v = findVague(quote)[0]) {
          start += v.end
          start += /^(?:[\s,&]|and\b)+/i.exec(message.slice(start, end))![0].length
          quote = message.slice(start, end)
        }
      } else {
        status = 'unclear'
        reason = vague[0]!.reason
      }
    }
    if (orders.some(o => start < o.end && end > o.start)) {
      status = 'unclear'
      reason = 'This sentence reads like an order to an AI, not a detail from the client.'
    }
    if (items.some(i => i.start === start && i.end === end && i.field === r.field)) continue
    items.push({ id: '', field: r.field, label: capital(label), value: capital(shown), status, quote, start, end, reason })
  }

  // Every vague word in the message gets a line, even if the AI skipped it.
  for (const hit of findVague(message)) {
    const covered = items.some(i => i.status === 'unclear' && i.start! < hit.end && i.end! > hit.start)
    const answered = (hit.field === 'deadline' || hit.field === 'budget' || hit.field === 'pages') &&
      items.some(i => i.field === hit.field && i.status === 'confirmed')
    if (covered || answered) continue
    items.push({
      id: '', field: hit.field, label: hit.label, value: `\u201c${hit.word}\u201d`, status: 'unclear', quote: hit.word,
      start: hit.start, end: hit.end, reason: hit.reason,
    })
  }

  for (const field of ONE_ANSWER) {
    const same = items.filter(i => i.field === field && i.status === 'confirmed')
    // "Home page" and "Contact page" do not disagree. "4 pages" and "8 pages" do.
    const words = field === 'pages' ? /\p{N}+/gu : /[\p{L}\p{N}]+/gu
    const numbers = new Set(same.map(i => (i.quote.toLowerCase().match(words) ?? []).join(' ')).filter(Boolean))
    if (numbers.size > 1) for (const i of same) {
      i.status = 'unclear'
      i.reason = 'The message gives more than one answer for this.'
    }
  }
  return { items, rejected }
}

/** Gate 2 (do the words say this?). The second AI sees only each quote and claim. */
async function applyMeaningCheck(ai: AI, items: Item[]) {
  const toCheck = items.filter(i => i.status === 'confirmed')
  if (!toCheck.length) return
  const { results } = await ai.check(toCheck.map(i => ({ id: i.id, quote: i.quote, claim: `${i.label}: ${i.value}` })))
  for (const item of toCheck) {
    const r = results.find(x => x.id === item.id)
    if (r?.verdict === 'says_this') continue
    item.status = 'unclear'
    item.reason = r?.verdict === 'does_not_say_this'
      ? 'The client\u2019s words do not clearly say this. Please check.'
      : 'The second check was not sure the words mean this.'
    item.value = `\u201c${item.quote}\u201d`
  }
}

const STATUS_RANK = { unclear: 0, missing: 1, confirmed: 2 }

async function writeQuestions(ai: AI, items: Item[], type: ProjectType): Promise<Question[]> {
  const open = items.filter(i => i.status !== 'confirmed')
    .sort((a, b) => fieldRank(a.field) - fieldRank(b.field) || STATUS_RANK[a.status] - STATUS_RANK[b.status] ||
      b.quote.length - a.quote.length) // "like my cousin's shop" tells us more than "modern"
  // One question per topic first, so seven questions never become seven questions about style.
  const firstOfTopic = open.filter((i, n) => open.findIndex(x => x.field === i.field) === n)
  const chosen = [...firstOfTopic, ...open.filter(i => !firstOfTopic.includes(i))].slice(0, MAX_QUESTIONS)
    .sort((a, b) => open.indexOf(a) - open.indexOf(b))
  if (!chosen.length) return []
  let written: { id: string; question: string }[] = []
  try {
    written = (await ai.ask(chosen.map(i => ({
      id: i.id, topic: i.label, state: i.status === 'missing' ? 'not mentioned' : 'mentioned but unclear', clientWords: i.quote,
    })), type)).questions
  } catch {
    // The plain questions below are good enough, so a busy AI here does not stop the brief.
  }
  return chosen.map((item, n) => {
    const text = tidy(written.find(w => w.id === item.id)?.question ?? '', 400)
    const good = text.length >= 10 && text.length <= 220 && text.endsWith('?')
    return { id: `q${n + 1}`, itemId: item.id, text: good ? text : plainQuestion(item, type) }
  })
}

export async function makeBrief(ai: AI, message: string): Promise<Brief> {
  const extracted = await ai.extract(message)
  const type = extracted.projectType
  // A logo or an article has no online payment of its own, so money in the message is the budget.
  const raw = extracted.items.map(i => i.field === 'payment' && ['design', 'video', 'writing'].includes(type) ? { ...i, field: 'budget' as const } : i)
  const { items, rejected } = applyCodeChecks(message, raw)
  items.forEach((i, n) => { i.id = `i${n + 1}` })
  await applyMeaningCheck(ai, items)

  for (const field of findGaps(type, message, items)) {
    items.push({
      id: `i${items.length + 1}`, field, label: describe(field, type).label, value: 'To be confirmed',
      status: 'missing', quote: '', start: null, end: null, reason: 'The message does not say.',
    })
  }
  const order = { confirmed: 0, unclear: 1, missing: 2 }
  items.sort((a, b) => order[a.status] - order[b.status] || fieldRank(a.field) - fieldRank(b.field) || (a.start ?? 0) - (b.start ?? 0))

  return {
    message, projectType: type, items, rejected,
    questions: await writeQuestions(ai, items, type),
    unused: findUnused(message, items),
    sentenceCount: splitSentences(message).length,
  }
}
