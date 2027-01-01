import { MAX_QUESTIONS, type Brief, type Field, type Item, type ProjectType, type Question, type Rejected } from '../shared/types.ts'
import type { AI, ExtractionResult } from './ai.ts'
import { describe, fieldRank, findGaps, plainQuestion } from './decisions.ts'
import { LOCAL_SCRIPT } from './languages.ts'
import { findQuote, findUnused, splitSentences } from './text.ts'
import { findVague, isConcrete, isDueDate, isOpen, isOrderToAI, withoutVague } from './vague.ts'

/** Fields with one answer. Two different answers mean we must ask. */
const ONE_ANSWER: Field[] = ['budget', 'deadline', 'pages']

const tidy = (s: string, max: number) => s.replace(/\s+/g, ' ').trim().slice(0, max)

/** Starts a line with a capital, but leaves names such as "iPhone" alone. */
const capital = (s: string) => /^\p{Ll}+(?![\p{L}])/u.test(s) ? s[0]!.toUpperCase() + s.slice(1) : s

const PIECES = /\b\d+\s+(?:[a-z]+\s+)?(?:shorts?|videos?|reels?|clips?|posts?|articles?|posters?|logos?|banners?|designs?|cards?|flyers?|words?)\b/i
const CUSTOMERS_PAY = /\b(?:online payments?|payment gateway|pay (?:online|by|with|through|via)|upi|gpay|razorpay|cash on delivery)\b|ஆன்லைன் பேமெ|ऑनलाइन (?:पेमेंट|भुगतान)/iu
const PLATFORM = /\b(?:android|iphone|ios|play store|app store)\b/i

/** "4 pages" and "8 pages" disagree. "4 posts" and "800 words", or two page names, do not. */
function countsClash(quotes: string[]) {
  const seen = new Map<string, string>()
  for (const q of quotes) for (const m of q.toLowerCase().matchAll(/(\d+)\s+(?:[a-z]+\s+)?(pages?|shorts?|videos?|reels?|clips?|posts?|articles?|posters?|logos?|banners?|designs?|cards?|flyers?|words?)\b/g)) {
    const unit = m[2]!.replace(/s$/, '')
    if (seen.has(unit) && seen.get(unit) !== m[1]) return true
    seen.set(unit, m[1]!)
  }
  return false
}

/** The AI often finds the right detail but files it under the wrong topic. These cases are safe to correct. */
function rightField(field: Field, quote: string, type: ProjectType): Field {
  const loose = field === 'features' || field === 'other'
  // A logo or an article has no online payment of its own, so money in the message is the budget.
  if (field === 'payment' && ['design', 'video', 'writing'].includes(type)) return 'budget'
  if (loose && ['design', 'video', 'writing'].includes(type) && PIECES.test(quote)) return 'pages'
  if (loose && ['website', 'app'].includes(type) && CUSTOMERS_PAY.test(quote)) return 'payment'
  if (loose && ['website', 'app'].includes(type) && /\b(?:domain|hosting)\b|டொமைன்|डोमेन|होस्टिंग/iu.test(quote)) return 'hosting'
  if (loose && type === 'app' && PLATFORM.test(quote)) return 'hosting'
  return field
}

/** Gate 1 (do the words exist?) and gate 3 (are the words vague?). */
function applyCodeChecks(message: string, raw: ExtractionResult['items']) {
  const items: Item[] = []
  const rejected: Rejected[] = []
  const orders = splitSentences(message).filter(s => isOrderToAI(s.text))
  for (const r of raw.slice(0, 40)) {
    const label = tidy(r.label, 60) || 'Detail'
    // "Gym name: Gym name" says nothing, so show the client's words ("Iron Lane") instead.
    const empty = r.value.trim().toLowerCase() === label.toLowerCase() && !r.quote.toLowerCase().includes(label.toLowerCase())
    let value = (!empty && tidy(r.value, 200)) || tidy(r.quote, 200)
    // The brief is in English. If the AI only copied Tamil or Hindi words, its English label says it better.
    if (['purpose', 'features', 'other'].includes(r.field) && LOCAL_SCRIPT.test(value) && !LOCAL_SCRIPT.test(label)) value = label
    value = value.replace(/ரூபாய்|रुपय[ेा]|रुपए/gu, 'rupees')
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
    // "Something professional" is about style, even if the AI filed it under features.
    const field = status === 'unclear' && (r.field === 'features' || r.field === 'other') && vague[0] ? vague[0].field : r.field
    if (orders.some(o => start < o.end && end > o.start)) {
      status = 'unclear'
      reason = 'This sentence reads like an order to an AI, not a detail from the client.'
    }
    if (items.some(i => i.start === start && i.end === end && i.field === field)) continue
    items.push({ id: '', field, label: capital(label), value: capital(shown), status, quote, start, end, reason })
  }

  // Every vague word in the message gets a line, even if the AI skipped it.
  for (const hit of findVague(message)) {
    // Only an unclear line on the same topic covers it: "modern website" under purpose does not ask about style.
    const covered = items.some(i => i.status === 'unclear' && i.field === hit.field && (
      (i.start! < hit.end && i.end! > hit.start) ||
      (i.quote.toLowerCase().includes(hit.word.toLowerCase())))) // the same word twice needs one line
    const answered = (hit.field === 'deadline' || hit.field === 'budget' || hit.field === 'pages') &&
      items.some(i => i.field === hit.field && i.status === 'confirmed')
    if (covered || answered) continue
    items.push({
      id: '', field: hit.field, label: hit.label, value: `\u201c${hit.word}\u201d`, status: 'unclear', quote: hit.word,
      start: hit.start, end: hit.end, reason: hit.reason,
    })
  }

  const sentences = splitSentences(message)
  const around = (i: Item) => sentences.filter(s => s.start < i.end! && s.end > i.start!).map(s => s.text).join(' ')
  for (const i of items) {
    if (i.field !== 'deadline' || i.status !== 'confirmed' || isDueDate(around(i))) continue
    i.status = 'unclear'
    i.reason = 'This date may be about something else, not when the work is needed.'
  }
  const open = sentences.filter(s => isOpen(s.text))
  for (const i of items) {
    if ((i.field !== 'budget' && i.field !== 'deadline') || i.status !== 'confirmed') continue
    if (!open.some(s => s.start < i.end! && s.end > i.start!)) continue
    i.status = 'unclear'
    i.reason = 'The client says this can still change.'
  }

  for (const field of ONE_ANSWER) {
    const same = items.filter(i => i.field === field && i.status === 'confirmed')
    const clash = field === 'pages' ? countsClash(same.map(i => i.quote))
      : new Set(same.map(i => (i.quote.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).join(' '))).size > 1
    if (clash) for (const i of same) {
      i.status = 'unclear'
      i.reason = 'The message gives more than one answer for this.'
    }
  }
  return { items, rejected }
}

/** Gate 2 (do the words say this?). The second AI sees each claim with its quote and the sentence around it, and nothing else. */
async function applyMeaningCheck(ai: AI, message: string, items: Item[]) {
  const sentences = splitSentences(message)
  const toCheck = items.filter(i => i.status === 'confirmed')
  if (!toCheck.length) return
  const { results } = await ai.check(toCheck.map(i => ({
    id: i.id, quote: i.quote,
    sentence: sentences.filter(s => s.start < i.end! && s.end > i.start!).map(s => s.text).join(' '),
    claim: `${i.label}: ${i.value}` })))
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
  // Missing topics get a fixed question. Only unclear ones need the client's words worked in by the AI.
  const unclear = chosen.filter(i => i.status === 'unclear')
  let written: { id: string; question: string }[] = []
  try {
    if (unclear.length) written = (await ai.ask(unclear.map(i => ({
      id: i.id, topic: i.label, whyUnclear: i.reason, clientWords: i.quote,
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
  message = message.normalize('NFC') // Hindi letters such as ढ़ can be stored in two ways
  const extracted = await ai.extract(message)
  const type = extracted.projectType
  const raw = extracted.items.map(i => ({ ...i, quote: i.quote.normalize('NFC'), field: rightField(i.field, i.quote, type) }))
  const { items, rejected } = applyCodeChecks(message, raw)
  items.forEach((i, n) => { i.id = `i${n + 1}` })
  await applyMeaningCheck(ai, message, items)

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
