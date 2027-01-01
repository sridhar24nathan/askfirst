import type { ReactNode } from 'react'
import type { Brief, Item } from '../../shared/types.ts'

interface Spot { item: Item; start: number; end: number }

/** The client's message, or one of their replies, with every used quote highlighted in place. */
export function Message({ brief, from, active, onPick }: { brief: Brief; from?: number; active: string | null; onPick: (id: string) => void }) {
  const message = from ? brief.replies?.[from - 1]?.text ?? '' : brief.message
  // A line that was answered later still shows where the client first wrote about it.
  const spots = brief.items.flatMap((item): Spot[] => [item, item.earlier].flatMap(q =>
    q && (q.from ?? 0) === (from ?? 0) && q.start !== null && q.end !== null && !item.edited ? [{ item, start: q.start, end: q.end }] : []))
    // The picked line wins where quotes overlap, then the shorter quote.
    .sort((a, b) => Number(b.item.id === active) - Number(a.item.id === active) || (a.end - a.start) - (b.end - b.start))
  const owner: (Spot | undefined)[] = Array(message.length)
  for (const s of spots) for (let i = s.start; i < s.end; i++) owner[i] ??= s

  const out: ReactNode[] = []
  for (let i = 0; i < message.length;) {
    const who = owner[i]
    let j = i + 1
    while (j < message.length && owner[j] === who) j++
    const text = message.slice(i, j)
    out.push(who
      ? <mark key={i} className={`${who.item.status} ${who.item.id === active ? 'active' : ''} cursor-pointer`} title={`${who.item.label}: ${who.item.status}`} onClick={() => onPick(who.item.id)}>{text}</mark>
      : text)
    i = j
  }
  return <p className="text-[17px] leading-8 break-words whitespace-pre-wrap">{out}</p>
}
