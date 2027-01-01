import type { Item, Status } from '../../shared/types.ts'

export const TAG: Record<Status, { text: string; look: string }> = {
  confirmed: { text: '\u2713 Confirmed', look: 'bg-lime border-transparent' },
  unclear: { text: '? Unclear', look: 'bg-orange border-transparent' },
  missing: { text: '+ Missing', look: 'bg-white border-dashed border-[#d6336c] text-pink' },
}

interface Props { item: Item; active: boolean; onPick: () => void; onChange: (patch: Partial<Item>) => void; onRemove: () => void }

export function Row({ item, active, onPick, onChange, onRemove }: Props) {
  const name = item.label || 'New line'
  return (
    <li id={`line-${item.id}`} className={`scroll-my-28 rounded-2xl border-2 p-3 transition-colors sm:p-4 ${active ? 'border-pen bg-[#eef3ff]' : 'border-paper bg-white'}`}>
      <div className="flex flex-wrap items-center gap-2">
        <input aria-label={`Name of line: ${name}`} value={item.label} maxLength={60} placeholder="Name"
          onFocus={onPick} onChange={e => onChange({ label: e.target.value })}
          className="min-w-0 flex-1 rounded px-1 py-1 text-sm font-semibold text-soft hover:bg-paper" />
        <select aria-label={`Label for ${name}`} value={item.status} onFocus={onPick} onChange={e => onChange({ status: e.target.value as Status })}
          className={`min-h-9 rounded-full border px-3 py-1 text-sm font-bold ${TAG[item.status].look}`}>
          {(Object.keys(TAG) as Status[]).map(s => <option key={s} value={s}>{TAG[s].text}</option>)}
        </select>
        <button onClick={onRemove} aria-label={`Remove ${name}`} title="Remove this line" className="size-8 rounded-md text-lg leading-none text-soft hover:bg-paper hover:text-pink">&times;</button>
      </div>
      <textarea aria-label={`Detail for ${name}`} value={item.value} maxLength={500} rows={1} placeholder="Type the detail"
        onFocus={onPick} onChange={e => onChange({ value: e.target.value })}
        className={`field-sizing-content mt-1 w-full resize-none rounded px-1 py-1 hover:bg-paper ${item.status === 'missing' ? 'text-soft italic' : 'font-semibold'}`} />
      <p className="px-1 text-sm text-soft">
        {item.edited ? 'Edited by you. Not shown as the client\u2019s words.'
          : item.quote ? <><button onClick={onPick} className="text-left font-medium text-pen underline decoration-dotted underline-offset-2">Client {item.from ? 'replied' : 'wrote'}: &ldquo;{item.quote}&rdquo;</button>{item.earlier && <span className="block">Before: &ldquo;{item.earlier.quote}&rdquo;</span>}{item.status === 'unclear' && <span className="block">{item.reason}</span>}</>
          : item.reason}
      </p>
    </li>
  )
}
