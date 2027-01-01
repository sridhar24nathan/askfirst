import { useState } from 'react'
import type { Status } from '../../shared/types.ts'
import type { User } from './account.ts'
import { MAX_DRAFTS, searchDrafts, type Draft } from './drafts.ts'

const when = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
const LOOK: [Status, string, string][] = [
  ['confirmed', 'Confirmed', 'bg-lime'],
  ['unclear', 'Unclear', 'bg-orange'],
  ['missing', 'Missing', 'border border-dashed border-[#d6336c] text-pink'],
]

interface Props { user: User | null; onDevice: number; onAccount: () => void; drafts: Draft[]; onOpen: (id: string) => void; onDelete: (d: Draft) => void; onDeleteAll: () => void; onNew: () => void }

export function History({ user, onDevice, onAccount, drafts, onOpen, onDelete, onDeleteAll, onNew }: Props) {
  const [query, setQuery] = useState('')
  const found = searchDrafts(drafts, query)
  return (
    <section className="mx-auto max-w-5xl pb-16">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="display pearl text-[clamp(2.8rem,7vw,5rem)] leading-none font-bold">History</h1>
          <p className="mt-3 max-w-[62ch] text-white/90">{user ? 'Your past briefs, saved in your account. You can open them on any device.' : 'Your past briefs, saved in this browser only. Clearing your browser data removes them.'} The newest {MAX_DRAFTS} are kept.</p>
          {user ? onDevice > 0 && <button onClick={onAccount} className="mt-1 text-left font-bold text-lime underline">{onDevice} more only on this device. Move to my account</button>
            : <button onClick={onAccount} className="mt-1 text-left font-bold text-lime underline">Log in to see your history on every device</button>}
        </div>
        {drafts.length > 0 && <button onClick={onDeleteAll} className="rounded-full bg-white px-5 py-2.5 font-bold text-pink hover:bg-[#fff0f5]">Delete all</button>}
      </div>

      {drafts.length === 0
        ? <div className="message bubble3d mt-8 bg-white p-10 text-ink text-center">
            <p className="text-lg font-bold">No briefs yet</p>
            <p className="mt-1 text-soft">Every brief you make will appear here.</p>
            <button onClick={onNew} className="mt-4 rounded-full bg-pen px-6 py-3 font-bold text-white hover:bg-[#0f37ab]">Make your first brief</button>
          </div>
        : <>
            <label className="mt-7 block font-semibold">Search your briefs
              <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Example: bakery, logo, Rs. 4000"
                className="mt-1.5 w-full rounded-full bg-white px-5 py-3.5 text-lg text-ink font-normal placeholder:text-[#6b7b98]" />
            </label>
            <p role="status" className="mt-3 text-white/90">{query.trim() ? `${found.length} of ${drafts.length} found` : `${drafts.length} ${drafts.length === 1 ? 'brief' : 'briefs'}`}</p>
            <ul className="deck mt-3 grid gap-4 lg:grid-cols-2">{found.map(d => (
              <li key={d.id} className="flex items-start gap-2 message bg-white p-5 text-ink">
                <button onClick={() => onOpen(d.id)} className="group min-w-0 flex-1 text-left">
                  <span className="display block text-2xl leading-tight font-bold text-pen group-hover:underline">{d.title}</span>
                  <span className="block text-sm text-soft">{when.format(d.at)}</span>
                  <span className="mt-1 line-clamp-2 break-words">{d.brief.message}</span>
                  <span className="mt-2 flex flex-wrap gap-2 text-sm font-bold">{LOOK.map(([s, name, look]) =>
                    <span key={s} className={`rounded-full px-3 py-1 ${look}`}>{d.brief.items.filter(i => i.status === s).length} {name}</span>)}</span>
                </button>
                <button onClick={() => onDelete(d)} aria-label={`Delete ${d.title}`} title="Delete" className="size-10 shrink-0 rounded-md text-xl text-soft hover:bg-paper hover:text-pink">&times;</button>
              </li>))}
            </ul>
            {found.length === 0 && <p className="mt-4 text-lg">Nothing matches &ldquo;{query.trim()}&rdquo;. Try another word.</p>}
          </>}
    </section>
  )
}
