import { bringBack, changes, timeline, type Change } from '../../shared/history.ts'
import type { Brief, Item, Status } from '../../shared/types.ts'

const when = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
const LOOK: Record<Status, [string, string]> = {
  confirmed: ['Confirmed', 'bg-lime'], unclear: ['Unclear', 'bg-orange'], missing: ['Missing', 'border border-dashed border-[#d6336c] text-pink'],
}
const Tag = ({ s }: { s: Status }) => <span className={`rounded-full px-2 py-0.5 text-sm font-bold ${LOOK[s][1]}`}>{LOOK[s][0]}</span>
const name = (i: Item) => i.label.trim() || 'New line'

/** Each changed line: what it was, and what it is now. */
export function Changes({ list }: { list: Change[] }) {
  return <ul className="grid gap-2 md:grid-cols-2">{list.map(({ kind, before, after }) => (
    <li key={(after ?? before)!.id} className="rounded-xl bg-paper p-3 text-ink">
      <p className="flex flex-wrap items-center gap-1.5"><span className="font-bold">{name((after ?? before)!)}</span>
        {kind === 'added' ? <>new <Tag s={after!.status} /></> : kind === 'removed' ? 'removed'
          : before!.status === after!.status ? <Tag s={after!.status} /> : <><Tag s={before!.status} /> is now <Tag s={after!.status} /></>}</p>
      {before && before.status !== 'missing' && before.value.trim() && before.value !== after?.value && <p className="text-soft line-through">{before.value}</p>}
      {after && after.value !== before?.value && <p>{after.value}</p>}
    </li>))}</ul>
}

export function Versions({ brief, madeAt, change }: { brief: Brief; madeAt: number; change: (b: Brief) => void }) {
  if (!brief.versions?.length) return null
  const all = timeline(brief, madeAt)
  return (
    <section className="mt-4 rounded-[28px] bg-white p-5 sm:p-6">
      <h2 className="display text-2xl font-bold text-pen">Version history</h2>
      <p className="text-soft">Earlier versions of this brief, newest first. Bringing one back keeps the others.</p>
      <ol className="mt-3 grid gap-2">{all.map((v, n) => (
        <li key={`${v.at}-${n}`} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 border-t border-line pt-3">
          <div className="min-w-0 flex-1 basis-64">
            <p className="font-bold">{v.name}{v.current && <span className="font-normal text-soft"> (on screen now)</span>}</p>
            <p className="text-sm text-soft">{when.format(v.at)}. {(['confirmed', 'unclear', 'missing'] as const).map(s => `${v.items.filter(i => i.status === s).length} ${LOOK[s][0]}`).join(', ')}</p>
            {v.changes.length > 0 && <details className="mt-1"><summary className="cursor-pointer font-bold text-pen">{v.changes.length} {v.changes.length === 1 ? 'line' : 'lines'} changed</summary><div className="mt-2"><Changes list={v.changes} /></div></details>}
          </div>
          {!v.current && changes(v.items, brief.items).length > 0 && <button onClick={() => change(bringBack(brief, v, Date.now(), madeAt))} aria-label={`Bring back: ${v.name}`} className="rounded-full border-2 border-pen px-4 py-1.5 font-bold text-pen hover:bg-pen hover:text-white">Bring back</button>}
        </li>))}</ol>
    </section>
  )
}
