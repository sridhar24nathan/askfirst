/** Runs the written requests on the real AI and saves every result, good or bad. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { groq } from '../server/ai.ts'
import { makeBrief } from '../server/pipeline.ts'
import type { Brief, Field } from '../shared/types.ts'
import { CASES, type Case } from './cases.ts'
import { LANGUAGES, LANGUAGES_UNSEEN } from './languages.ts'
import { UNSEEN } from './unseen.ts'

const args = process.argv.slice(2)
/** --fast runs 5 requests at once. Use it only when the key has limits above the free plan. */
const fast = args.includes('--fast')
const unseen = args.includes('--unseen'), languages = args.includes('--languages')
const FILE = new URL(unseen && languages ? './results-languages-unseen.json' : unseen ? './results-unseen.json' : languages ? './results-languages.json' : './results.json', import.meta.url)
const only = args.filter(a => !a.startsWith('--'))
interface Result { id: string; kind: string; seconds: number; right: number; total: number; wrong: string[]; brief?: Brief; error?: string }

export function score(c: Case, b: Brief) {
  const has = (f: Field, s: string) => b.items.some(i => i.field === f && i.status === s)
  const wrong: string[] = []
  let total = 0
  for (const s of ['confirmed', 'unclear', 'missing'] as const) for (const f of c[s] ?? []) {
    total++
    const found = b.items.filter(i => i.field === f).map(i => i.status).join('+') || 'none'
    if (!has(f, s)) wrong.push(`${f}: expected ${s}, got ${found}`)
  }
  for (const word of c.never ?? []) {
    total++
    const bad = b.items.find(i => i.status === 'confirmed' && `${i.label} ${i.value}`.toLowerCase().includes(word.toLowerCase()))
    if (bad) wrong.push(`confirmed line contains "${word}": ${bad.value}`)
  }
  return { right: total - wrong.length, total, wrong }
}

const old: Result[] = only.length && existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : []
const results = new Map(old.map(r => [r.id, r]))
const queue = (unseen && languages ? LANGUAGES_UNSEEN : unseen ? UNSEEN : languages ? LANGUAGES : CASES).filter(c => !only.length || only.some(o => c.id.startsWith(o)))
async function worker() {
 for (let c = queue.shift(); c; c = queue.shift()) {
  const t = Date.now()
  try {
    const brief = await makeBrief(groq, c.message)
    results.set(c.id, { id: c.id, kind: c.kind, seconds: (Date.now() - t) / 1000, ...score(c, brief), brief })
  } catch (e) {
    results.set(c.id, { id: c.id, kind: c.kind, seconds: (Date.now() - t) / 1000, right: 0, total: 0, wrong: [], error: (e as Error).message })
  }
  const r = results.get(c.id)!
  console.log(`${r.id}: ${r.error ? 'NO BRIEF ' + r.error : `${r.right}/${r.total} in ${r.seconds.toFixed(1)}s`}${r.wrong.length ? '\n   ' + r.wrong.join('\n   ') : ''}`)
  writeFileSync(FILE, JSON.stringify([...results.values()].sort((a, b) => a.id.localeCompare(b.id)), null, 1))
  if (!fast) await new Promise(done => setTimeout(done, Math.max(0, 13_000 - (Date.now() - t)))) // stay under the free per-minute limits
 }
}
await Promise.all(Array.from({ length: fast ? 5 : 1 }, worker))
const all = [...results.values()], ok = all.filter(r => !r.error)
const sum = (f: (r: Result) => number) => ok.reduce((n, r) => n + f(r), 0)
const secs = ok.map(r => r.seconds).sort((a, b) => a - b)
console.log(`\nBriefs made: ${ok.length}/${all.length}. Labels right: ${sum(r => r.right)}/${sum(r => r.total)}. Fully right: ${ok.filter(r => !r.wrong.length).length}/${ok.length}.`)
console.log(`AI suggestions removed by the quote check: ${sum(r => r.brief!.rejected.length)}. Middle time: ${secs[Math.floor(secs.length / 2)]?.toFixed(1)}s.`)
if (languages) {
  const lines = ok.flatMap(r => r.brief!.items.filter(i => i.status === 'confirmed'))
  const foreign = lines.filter(i => /[\p{Script=Tamil}\p{Script=Devanagari}]/u.test(`${i.label} ${i.value}`))
  console.log(`Confirmed lines written in English: ${lines.length - foreign.length}/${lines.length}.`)
}
