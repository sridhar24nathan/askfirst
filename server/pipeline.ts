import { MAX_QUESTIONS, type Brief, type Field, type Item, type OpenPoint, type ProjectType, type Question, type Rejected, type Reply } from '../shared/types.ts'
import { isConflict, ONE_ANSWER, TWO_ANSWERS } from '../shared/brief.ts'
import { contentPartsLine } from '../shared/content.ts'
import { needsPageNames, pageCounts, pageNamesLine } from '../shared/pages.ts'
import type { AI, ExtractionResult } from './ai.ts'
import { describe, fieldRank, findGaps, plainQuestion } from './decisions.ts'
import { LOCAL_SCRIPT, REFUSED } from './languages.ts'
import { findQuote, findUnused, splitSentences } from './text.ts'
import { findMaybe, findVague, isConcrete, isDueDate, isOpen, isOrderToAI, withoutVague } from './vague.ts'

const tidy = (s: string, max: number) => s.replace(/\s+/g, ' ').trim().slice(0, max)

/** Starts a line with a capital, but leaves names such as "iPhone" alone. */
const capital = (s: string) => /^\p{Ll}+(?![\p{L}])/u.test(s) ? s[0]!.toUpperCase() + s.slice(1) : s

const PIECES = /\b\d+\s+(?:[a-z]+\s+)?(?:shorts?|videos?|reels?|clips?|posts?|articles?|posters?|logos?|banners?|designs?|cards?|flyers?|words?)\b/i
const CUSTOMERS_PAY = /\b(?:online payments?|payment gateway|pay (?:online|by|with|through|via)|upi|gpay|razorpay|cash on delivery)\b|ஆன்லைன் பேமெ|ऑनलाइन (?:पेमेंट|भुगतान)/iu
const PLATFORM = /\b(?:android|iphone|ios|play store|app store)\b/i

/** "4 pages" and "8 pages" disagree. "4 posts" and "800 words", or two page names, do not. */
function countsClash(quotes: string[]) {
  if (new Set(quotes.flatMap(pageCounts)).size > 1) return true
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

const SAYS_NO = /\b(?:no|not|none|never|without|only|avoid|isn't|don't|doesn't|won't)\b/i
/** The client did not choose: "you decide", "not sure". */
const NO_ANSWER = /\b(?:(?:you|u)(?: can| may)? (?:decide|choose|suggest|tell me)|up to you|not (?:yet )?(?:sure|decided)|don['\u2019]?t know|no idea)\b|^(?:maybe |may be )?later[.!]*$/i
const EXTRA_PAGE = /^(?:an?|one more|another|extra)\s+(?:\S+\s+)?page\s+(?:in|about|for|with|of)\b/i

/** An item that may answer one of our questions. */
type Answer = Item & { answers?: string }

/** Gate 1 (do the words exist?) and gate 3 (are the words vague?). */
function applyCodeChecks(message: string, raw: (ExtractionResult['items'][number] & { answers?: string })[]) {
  const items: Answer[] = []
  const rejected: Rejected[] = []
  const sure = new Set<Answer>() // code settled the meaning, so the AI is not asked again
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

    // A "no" must never turn into a "yes", so code writes these itself.
    const refused = r.clear ? REFUSED.exec(quote) : null
    const byCode = !!refused && (r.field === 'payment' || !SAYS_NO.test(value))
    if (byCode) value = r.field === 'payment' && /online|ஆன்லைன்|ऑनलाइन/iu.test(refused![1]!) ? 'No online payment' : `Not wanted: ${refused![1]}`
    if (r.answers && status === 'confirmed') {
      const short = quote.trim().split(/\s+/).length <= 3
      const no = /^(?:no|nope|nahin?|illa|illai|இல்லை|नहीं)(?![\p{L}\p{M}])/iu.test(quote), yes = /^(?:yes|yeah|yep|haan?|aama|ஆமா(?:ம்)?|हाँ|हां)(?![\p{L}\p{M}])/iu.test(quote)
      if (NO_ANSWER.test(quote)) { status = 'unclear'; reason = 'The client has not decided this.' }
      else if (short && ((no && !SAYS_NO.test(value)) || (yes && /^(?:no|not)\b/i.test(value)))) { status = 'unclear'; reason = 'This short answer may mean the opposite. Please check.'; value = `\u201c${quote}\u201d` }
    }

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
    items.push({ id: '', field, label: capital(label), value: capital(shown), status, quote, start, end, reason, ...(r.answers && { answers: r.answers }) })
    if (byCode) sure.add(items.at(-1)!)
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
    // "20 January" alone is a due date when it answers our question about the deadline.
    if (i.field !== 'deadline' || i.status !== 'confirmed' || i.answers || isDueDate(around(i))) continue
    i.status = 'unclear'
    i.reason = 'This date may be about something else, not when the work is needed.'
  }
  for (const i of items) {
    // What is being made stays clear. "No" is an answer, even in a sentence with "maybe".
    if (i.status !== 'confirmed' || i.field === 'purpose' || sure.has(i)) continue
    const maybe = findMaybe(message, i.start!, i.end!)
    if (!maybe) continue
    i.status = 'unclear'
    i.reason = `The client wrote \u201c${maybe}\u201d, so this is not decided yet.`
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
      i.reason = TWO_ANSWERS
    }
  }
  return { items, rejected, sure }
}

/** Gate 2 (do the words say this?). The second AI sees each claim with its quote and the sentence around it, and nothing else. */
async function applyMeaningCheck(ai: AI, message: string, items: Answer[], sure: Set<Answer>, asked = new Map<string, OpenPoint>()) {
  const sentences = splitSentences(message)
  const toCheck = items.filter(i => i.status === 'confirmed' && !sure.has(i))
  if (!toCheck.length) return
  const { results } = await ai.check(toCheck.map(i => ({
    id: i.id, quote: i.quote,
    sentence: sentences.filter(s => s.start < i.end! && s.end > i.start!).map(s => s.text).join(' '),
    claim: `${i.label}: ${i.value}`,
    ...(i.answers && asked.get(i.answers)?.question && { question: asked.get(i.answers)!.question }) })))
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
  const clash = (i: Item) => items.filter(x => x.field === i.field && isConflict(x))
  const rank = (i: Item) => isConflict(i) ? ONE_ANSWER.indexOf(i.field) : ONE_ANSWER.length
  const open = items.filter(i => i.status !== 'confirmed' && !(isConflict(i) && clash(i)[0] !== i)) // one question settles a conflict
    .sort((a, b) => rank(a) - rank(b) || fieldRank(a.field) - fieldRank(b.field) || STATUS_RANK[a.status] - STATUS_RANK[b.status] ||
      b.quote.length - a.quote.length) // "like my cousin's shop" tells us more than "modern"
  // One question per topic first, so seven questions never become seven questions about style.
  const firstOfTopic = open.filter((i, n) => open.findIndex(x => x.field === i.field) === n)
  const chosen = [...firstOfTopic, ...open.filter(i => !firstOfTopic.includes(i))].slice(0, MAX_QUESTIONS)
    .sort((a, b) => open.indexOf(a) - open.indexOf(b))
  if (!chosen.length) return []
  // Missing topics get a fixed question. Only unclear ones need the client's words worked in by the AI.
  const unclear = chosen.filter(i => i.status === 'unclear' && !isConflict(i))
  let written: { id: string; question: string }[] = []
  try {
    if (unclear.length) written = (await ai.ask(unclear.map(i => ({
      id: i.id, topic: i.label, whyUnclear: i.reason, clientWords: i.quote,
    })), type)).questions
  } catch {
    // The plain questions below are good enough, so a busy AI here does not stop the brief.
  }
  return chosen.map((item, n) => {
    if (isConflict(item)) {
      const answers = clash(item).map(i => i.quote.replace(/[\s.,!;]+$/, '')).map(q => `\u201c${q.length > 60 ? q.slice(0, 57).trimEnd() + '...' : q}\u201d`)
      return { id: `q${n + 1}`, itemId: item.id, text: `You wrote ${answers.join(' and ')}. Which one is right?` }
    }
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
  const { items, rejected, sure } = applyCodeChecks(message, raw)
  items.forEach((i, n) => { i.id = `i${n + 1}` })
  await applyMeaningCheck(ai, message, items, sure)

  for (const field of findGaps(type, message, items)) {
    items.push({
      id: `i${items.length + 1}`, field, label: describe(field, type).label, value: 'To be confirmed',
      status: 'missing', quote: '', start: null, end: null, reason: 'The message does not say.',
    })
  }
  const parts = type === 'website' ? contentPartsLine(items, message, `i${items.length + 1}`) : null
  if (parts) items.push(parts)
  if (type === 'website' && needsPageNames(items, message)) items.push(pageNamesLine(`i${items.length + 1}`))
  const order = { confirmed: 0, unclear: 1, missing: 2 }
  items.sort((a, b) => order[a.status] - order[b.status] || fieldRank(a.field) - fieldRank(b.field) || (a.start ?? 0) - (b.start ?? 0))

  return {
    message, projectType: type, items, rejected,
    questions: await writeQuestions(ai, items, type),
    unused: findUnused(message, items),
    sentenceCount: splitSentences(message).length,
  }
}

/** "6. I like the photos" answers question 6, even when the AI did not say so. Only the first detail after the number counts. */
function byNumber(message: string, quote: string, open: OpenPoint[]) {
  const before = message.slice(0, Math.max(0, message.indexOf(quote)))
  const mark = /(?:^|[\s,;])(\d{1,2})[.)]\s*[^.!?\n]{0,20}$/.exec(before)
  return mark ? open.find(p => p.number === Number(mark[1])) : undefined
}

/** Reads a client's reply with the same gates as the first message. Joining it to the brief happens in shared/merge.ts. */
export async function readReply(ai: AI, text: string, open: OpenPoint[], type: ProjectType): Promise<Reply> {
  const message = text.normalize('NFC')
  const asked = new Map(open.map(p => [p.id, p]))
  const found = (await ai.reply(message, open)).items
  const taken = new Set(found.map(i => i.answers))
  const raw = found.map(i => {
    const quote = i.quote.normalize('NFC')
    // "Also a page in Tamil" is one more thing to build, not the answer to "Which pages do you need?"
    if (i.field === 'pages' && EXTRA_PAGE.test(quote)) return { ...i, quote, answers: '', field: 'features' as const }
    let point = asked.get(i.answers)
    if (!point) {
      const numbered = byNumber(message, quote, open)
      if (numbered && !taken.has(numbered.id)) { point = numbered; taken.add(numbered.id) }
    }
    return { ...i, quote, answers: point?.id ?? '', field: point?.field ?? rightField(i.field, i.quote, type) }
  })
  const { items, rejected, sure } = applyCodeChecks(message, raw)
  items.forEach((i, n) => { i.id = `r${n + 1}` })
  await applyMeaningCheck(ai, message, items, sure, asked)
  return { items, rejected, questions: await writeQuestions(ai, items, type), unused: findUnused(message, items), sentenceCount: splitSentences(message).length }
}
