import type { ReactNode } from 'react'
import type { Brief, Item } from '../../shared/types.ts'

/** The client's message with every used quote highlighted in place. */
export function Message({ brief, active, onPick }: { brief: Brief; active: string | null; onPick: (id: string) => void }) {
  const { message } = brief
  // The picked line wins where quotes overlap, then the shorter quote.
  const spans = brief.items
    .filter((i): i is Item & { start: number; end: number } => i.start !== null && i.end !== null && !i.edited)
    .sort((a, b) => Number(b.id === active) - Number(a.id === active) || (a.end - a.start) - (b.end - b.start))
  const owner: (typeof spans[number] | undefined)[] = Array(message.length)
  for (const s of spans) for (let i = s.start; i < s.end; i++) owner[i] ??= s

  const out: ReactNode[] = []
  for (let i = 0; i < message.length;) {
    const who = owner[i]
    let j = i + 1
    while (j < message.length && owner[j] === who) j++
    const text = message.slice(i, j)
    out.push(who
      ? <mark key={i} className={`${who.status} ${who.id === active ? 'active' : ''} cursor-pointer`} title={`${who.label}: ${who.status}`} onClick={() => onPick(who.id)}>{text}</mark>
      : text)
    i = j
  }
  return <p className="text-[17px] leading-8 break-words whitespace-pre-wrap">{out}</p>
}
