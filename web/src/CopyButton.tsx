import { useState } from 'react'

/** Older way to copy, for browsers that block the clipboard. */
function copyOldWay(text: string) {
  const area = document.createElement('textarea')
  area.value = text
  area.style.cssText = 'position:fixed;opacity:0'
  document.body.append(area)
  area.select()
  try { return document.execCommand('copy') } catch { return false } finally { area.remove() }
}

export function CopyButton({ text, label, main }: { text: string; label: string; main?: boolean }) {
  const [state, setState] = useState<'' | 'done' | 'failed'>('')
  async function copy() {
    const ok = await (navigator.clipboard?.writeText(text).then(() => true, () => false) ?? false) || copyOldWay(text)
    setState(ok ? 'done' : 'failed')
    if (ok) setTimeout(() => setState(''), 2500)
  }
  return <><button onClick={copy} className={`rounded-full px-5 py-3 font-bold transition-colors ${main ? 'bg-lime text-ink hover:bg-white' : 'bg-white text-pen hover:bg-lime hover:text-ink'}`}>
    <span aria-live="polite">{state === 'done' ? 'Copied \u2713' : state === 'failed' ? 'Try again' : label}</span>
  </button>
  {state === 'failed' && <div role="alert" className="basis-full">
    <label className="text-sm font-semibold">Your browser blocked copying. Select this text and copy it yourself.
      <textarea readOnly value={text} rows={6} onFocus={e => e.target.select()} className="mt-1 w-full rounded-lg border border-line bg-white p-2 font-normal text-ink" />
    </label>
    <button onClick={() => setState('')} className="font-bold underline">Close</button>
  </div>}</>
}
