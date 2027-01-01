import { useEffect, useRef, useState } from 'react'
import { briefText, deliverables, questionsText } from '../../shared/brief.ts'
import { MAX_MESSAGE, type Brief, type Item, type Status } from '../../shared/types.ts'
import { loadDrafts, MAX_DRAFTS, saveDrafts, type Draft } from './drafts.ts'
import { History } from './History.tsx'
import { Message } from './Message.tsx'
import { Row } from './Row.tsx'
import { SAMPLES } from './samples.ts'

const API = import.meta.env.VITE_API_URL ?? ''
const newId = () => Math.random().toString(36).slice(2, 10)
const card = 'rounded-xl border border-line bg-white p-4 sm:p-5'
const h2 = 'text-lg font-bold text-pen'

function titleFor(b: Brief) {
  const purpose = b.items.find(i => i.field === 'purpose' && i.status === 'confirmed')
  const text = purpose?.value ?? b.message.split(/[.!?\n]/)[0]!
  return text.length > 40 ? text.slice(0, 38).trimEnd() + '\u2026' : text
}

export function App() {
  const [drafts, setDrafts] = useState<Draft[]>(loadDrafts)
  // The page lives in the address (#history, #brief-abc), so the phone's Back button and refresh work.
  const [place, setPlace] = useState(() => location.hash.slice(1))
  const openId = place.startsWith('brief-') ? place.slice(6) : null
  const go = (to: string) => { location.hash = to; setPlace(to); setError(''); window.scrollTo(0, 0) }
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [slow, setSlow] = useState(false)
  const [error, setError] = useState('')
  const [unsaved, setUnsaved] = useState(false)
  const box = useRef<HTMLTextAreaElement>(null)
  const draft = drafts.find(d => d.id === openId)

  // The free server sleeps when unused. This wakes it while the person is still typing.
  useEffect(() => { fetch(`${API}/api/health`).catch(() => {}) }, [])
  useEffect(() => {
    const follow = () => setPlace(location.hash.slice(1))
    window.addEventListener('hashchange', follow)
    return () => window.removeEventListener('hashchange', follow)
  }, [])
  useEffect(() => { setUnsaved(!saveDrafts(drafts)) }, [drafts])

  async function make() {
    if (busy) return
    const message = text.trim()
    if (!message) { setError('Please paste the client\u2019s message first.'); box.current?.focus(); return }
    setBusy(true); setError('')
    const timer = setTimeout(() => setSlow(true), 9000)
    try {
      const res = await fetch(`${API}/api/brief`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message }), signal: AbortSignal.timeout(120_000) })
      const body = await res.json().catch(() => null)
      if (!res.ok || !body?.items) { setError(body?.error ?? 'The server did not answer properly. Your text is still here. Please try again.'); return }
      const d: Draft = { id: newId(), title: titleFor(body), at: Date.now(), brief: body }
      setDrafts(list => [d, ...list].slice(0, MAX_DRAFTS)); setText(''); go(`brief-${d.id}`)
    } catch {
      setError('We could not reach the server. Check your internet and try again. Your text is still here.')
    } finally { clearTimeout(timer); setSlow(false); setBusy(false) }
  }

  const change = (brief: Brief) => setDrafts(list => list.map(d => d.id === openId ? { ...d, brief } : d))
  const startNew = () => { go(''); setTimeout(() => box.current?.focus()) }
  const remove = (d: Draft) => {
    if (!confirm(`Delete the draft \u201c${d.title}\u201d from this device?`)) return
    setDrafts(list => list.filter(x => x.id !== d.id))
    if (d.id === openId) go('')
  }
  const removeAll = () => {
    if (confirm(`Delete all ${drafts.length} briefs from this device? This cannot be undone.`)) setDrafts([])
  }

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[230px_1fr]">
      <aside className="bg-ink p-4 text-white lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col lg:overflow-y-auto">
        <div className="flex items-center justify-between lg:block">
          <p className="text-2xl font-extrabold tracking-tight">AskFirst</p>
          <nav className="flex gap-2 lg:mt-4 lg:flex-col">
            {(draft || place === 'history') && <button onClick={startNew} className="rounded-lg bg-lime px-4 py-2 font-bold text-ink">+ New<span className="max-sm:sr-only"> request</span></button>}
            <button onClick={() => go('history')} aria-current={place === 'history' ? 'page' : undefined} className={`rounded-lg border border-[#5b7299] px-4 py-2 font-bold lg:text-left ${place === 'history' ? 'bg-[#2b4468]' : 'hover:bg-[#1b3352]'}`}>History ({drafts.length})</button>
          </nav>
        </div>
        {drafts.length > 0 && <>
          <h2 className="mt-4 text-sm text-[#c4d2ea]">Recent on this device</h2>
          <ul className="mt-1 flex gap-1 overflow-x-auto lg:block">
            {drafts.slice(0, 6).map(d => (
              <li key={d.id} className={`flex shrink-0 items-center rounded-lg lg:mt-1 ${d.id === openId ? 'bg-[#2b4468]' : 'hover:bg-[#1b3352]'}`}>
                <button onClick={() => go(`brief-${d.id}`)} aria-current={d.id === openId} className="max-w-44 flex-1 truncate px-3 py-2 text-left">{d.title}</button>
                <button onClick={() => remove(d)} aria-label={`Delete draft ${d.title}`} className="size-9 text-lg text-[#c4d2ea] hover:text-white">&times;</button>
              </li>
            ))}
          </ul>
        </>}
        <p className="mt-auto hidden pt-6 text-sm text-[#c4d2ea] lg:block">No login. Our server does not store your text.</p>
      </aside>

      <main className="mx-auto w-full max-w-[1320px] p-4 sm:p-6">
        {unsaved && <p role="alert" className="mb-4 rounded-lg bg-orange p-3">This browser is not saving drafts. Copy your brief before you close the page.</p>}
        {draft
          ? <BriefView key={draft.id} draft={draft} change={change} />
          : place === 'history' ? <History drafts={drafts} onOpen={id => go(`brief-${id}`)} onDelete={remove} onDeleteAll={removeAll} onNew={startNew} />
          : <section className="mx-auto max-w-3xl py-2 sm:py-8">
              <h1 className="text-3xl font-extrabold tracking-tight sm:text-5xl">Turn a vague client message into a clear brief.</h1>
              <p className="mt-3 text-lg text-soft">AskFirst shows what the client really said, what is unclear and what is missing. It never guesses. It gives you the questions to ask.</p>
              <form onSubmit={e => { e.preventDefault(); void make() }} className={`${card} mt-6`}>
                <label htmlFor="message" className="text-lg font-bold">Paste the client&rsquo;s message</label>
                <textarea id="message" ref={box} value={text} disabled={busy} onChange={e => { setText(e.target.value); setError('') }} rows={7}
                  aria-describedby="privacy count" aria-invalid={!!error}
                  onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void make() } }}
                  placeholder="Example: Hi, we need a nice website for our shop, quickly please..."
                  className="mt-2 w-full rounded-lg border border-line p-3 text-[17px] leading-7 placeholder:text-[#6b7b98] disabled:bg-paper" />
                <div className="flex flex-wrap justify-between gap-2 text-sm text-soft">
                  <p id="privacy">The text is sent to an AI provider (Groq) to be read. Remove phone numbers, addresses and other private details first.</p>
                  <p id="count" className={text.length > MAX_MESSAGE ? 'font-bold text-pink' : ''}>{text.length} / {MAX_MESSAGE}</p>
                </div>
                {error && <p role="alert" className="mt-3 rounded-lg border border-[#d6336c] bg-[#fff0f5] p-3 font-semibold text-pink">{error}</p>}
                <button disabled={busy || text.length > MAX_MESSAGE} className="mt-4 w-full rounded-lg bg-pen px-6 py-3 text-lg font-bold text-white hover:bg-[#0f37ab] disabled:opacity-60 sm:w-auto">{busy ? 'Reading and checking\u2026' : 'Make the brief'}</button>
                <p role="status" className="mt-2 min-h-6 text-soft">{busy && (slow ? 'Still working. The free server may be waking up, which can take about a minute.' : 'Finding details, then checking every quote against the message.')}</p>
              </form>
              <div className="mt-5 flex flex-wrap items-center gap-2">
                <span className="text-soft">No message yet? Try one:</span>
                {SAMPLES.map(s => <button key={s.name} disabled={busy} onClick={() => { setText(s.text); setError(''); box.current?.focus() }} className="rounded-lg border border-pen bg-white px-3 py-1.5 font-semibold text-pen hover:bg-[#eef3ff]">{s.name}</button>)}
              </div>
              <dl className="mt-8 grid gap-4 sm:grid-cols-3">
                <div><dt><mark className="confirmed font-bold">Confirmed</mark></dt><dd className="mt-1 text-soft">The client said it. You see the exact words.</dd></div>
                <div><dt><mark className="unclear font-bold">Unclear</mark></dt><dd className="mt-1 text-soft">The client said it, but it can mean many things.</dd></div>
                <div><dt><span className="rounded border-2 border-dashed border-[#d6336c] px-1 font-bold text-pink">Missing</span></dt><dd className="mt-1 text-soft">The client never said it. We ask, never guess.</dd></div>
              </dl>
            </section>}
      </main>
    </div>
  )
}

/** Older way to copy, for browsers that block the clipboard. */
function copyOldWay(text: string) {
  const area = document.createElement('textarea')
  area.value = text
  area.style.cssText = 'position:fixed;opacity:0'
  document.body.append(area)
  area.select()
  try { return document.execCommand('copy') } catch { return false } finally { area.remove() }
}

function CopyButton({ text, label, main }: { text: string; label: string; main?: boolean }) {
  const [state, setState] = useState<'' | 'done' | 'failed'>('')
  async function copy() {
    const ok = await (navigator.clipboard?.writeText(text).then(() => true, () => false) ?? false) || copyOldWay(text)
    setState(ok ? 'done' : 'failed')
    if (ok) setTimeout(() => setState(''), 2500)
  }
  return <><button onClick={copy} className={`rounded-lg border border-pen px-4 py-2 font-bold ${main ? 'bg-pen text-white hover:bg-[#0f37ab]' : 'bg-white text-pen hover:bg-[#eef3ff]'}`}>
    <span aria-live="polite">{state === 'done' ? 'Copied \u2713' : state === 'failed' ? 'Try again' : label}</span>
  </button>
  {state === 'failed' && <div role="alert" className="basis-full">
    <label className="text-sm font-semibold text-pink">Your browser blocked copying. Select this text and copy it yourself.
      <textarea readOnly value={text} rows={6} onFocus={e => e.target.select()} className="mt-1 w-full rounded-lg border border-line bg-white p-2 font-normal text-ink" />
    </label>
    <button onClick={() => setState('')} className="font-bold text-pen underline">Close</button>
  </div>}</>
}

function BriefView({ draft, change }: { draft: Draft; change: (b: Brief) => void }) {
  const { brief } = draft
  const [active, setActive] = useState<string | null>(null)
  const count = (s: Status) => brief.items.filter(i => i.status === s).length
  const todo = deliverables(brief.items)
  const setItems = (items: Item[]) => change({ ...brief, items })

  const pick = (id: string, scroll = false) => {
    setActive(id)
    if (scroll) document.getElementById(`line-${id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }
  const edit = (id: string, patch: Partial<Item>) => setItems(brief.items.map(i => i.id === id ? { ...i, ...patch, edited: true } : i))
  const removeItem = (id: string) => change({ ...brief, items: brief.items.filter(i => i.id !== id), questions: brief.questions.filter(q => q.itemId !== id) })
  const addLine = (value = '') => {
    const id = newId()
    setItems([...brief.items, { id, field: 'other', label: '', value, status: 'unclear', quote: '', start: null, end: null, reason: '', edited: true }])
    setActive(id)
    setTimeout(() => document.querySelector<HTMLInputElement>(`#line-${id} input`)?.focus())
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-extrabold sm:text-3xl">{draft.title}</h1><p className="text-soft">Draft for your review. Nothing is sent to the client.</p></div>
        <div className="flex flex-wrap gap-2">
          {brief.questions.length > 0 && <CopyButton label="Copy questions" text={questionsText(brief)} />}
          <CopyButton main label="Copy brief" text={briefText(brief, draft.title)} />
        </div>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-3 lg:grid-cols-[1fr_1fr_1fr_2fr]">
        {([['confirmed', 'Confirmed', 'bg-lime'], ['unclear', 'Unclear', 'bg-orange'], ['missing', 'Missing', 'border-2 border-dashed border-[#d6336c] bg-white text-pink']] as const).map(([s, name, look]) =>
          <p key={s} className={`rounded-xl px-3 py-2 font-bold sm:px-4 ${look}`}><span className="block text-3xl font-extrabold">{count(s)}</span>{name}</p>)}
        <div className="col-span-3 rounded-xl bg-white px-4 py-2 lg:col-span-1">
          <p className="font-bold">Checked by code, not by AI</p>
          <ul className="text-sm text-soft">
            <li>{'\u2713'} Every quote shown was found in the message</li>
            <li>{brief.unused.length ? `! ${brief.unused.length} of ${brief.sentenceCount} sentences not used: please check below` : '\u2713 No sentence with details was skipped'}</li>
            {brief.rejected.length > 0 && <li>{'\u2713'} {brief.rejected.length} AI suggestion{brief.rejected.length > 1 ? 's' : ''} removed: words not in the message</li>}
          </ul>
        </div>
      </div>

      <div className="mt-4 grid items-start gap-4 lg:grid-cols-2 xl:grid-cols-[1fr_1.45fr_1fr]">
        <div className="grid gap-4 xl:sticky xl:top-4">
          <section className={card}><h2 className={h2}>Client&rsquo;s message</h2><div className="mt-2"><Message brief={brief} active={active} onPick={id => pick(id, true)} /></div><p className="mt-2 text-sm text-soft">Text without a colour was not used in the brief.</p></section>
          {brief.unused.length > 0 && <section className={`${card} border-2 border-pen`}>
            <h2 className={h2}>Not used: please check</h2>
            <p className="text-sm text-soft">No line uses these sentences. Add any that matter.</p>
            <ul className="mt-2 grid gap-2">{brief.unused.map(u => <li key={u.start} className="rounded-lg bg-paper p-2"><p>&ldquo;{u.text}&rdquo;</p>
              <div className="mt-1 flex gap-4 text-sm font-bold text-pen">
                <button className="underline" onClick={() => {
                  const id = newId()
                  change({ ...brief, unused: brief.unused.filter(x => x !== u), items: [...brief.items, { id, field: 'other', label: 'From the message', value: u.text, status: 'unclear', quote: u.text, start: u.start, end: u.end, reason: 'You added this sentence.' }] })
                  setActive(id)
                }}>Add to brief</button>
                <button className="underline" onClick={() => change({ ...brief, unused: brief.unused.filter(x => x !== u) })}>Not needed</button>
              </div></li>)}</ul>
          </section>}
          <section className={card}>
            <h2 className={h2}>Deliverables checklist</h2>
            {todo.length ? <ul className="mt-2 grid gap-1">{todo.map(i => <li key={i.id} className="flex gap-2"><span aria-hidden className="mt-1 size-4 shrink-0 rounded border-2 border-pen" />{i.value}</li>)}</ul>
              : <p className="mt-1 text-soft">Nothing is confirmed yet. Ask the questions first.</p>}
          </section>
        </div>

        <section className={card}>
          <div className="flex items-baseline justify-between"><h2 className={h2}>Draft brief</h2><span className="text-sm text-soft">Click any line to edit</span></div>
          <ul className="mt-3 grid gap-2">{brief.items.map(i => <Row key={i.id} item={i} active={active === i.id} onPick={() => pick(i.id)} onChange={p => edit(i.id, p)} onRemove={() => removeItem(i.id)} />)}</ul>
          <button onClick={() => addLine()} className="mt-3 w-full rounded-lg border-2 border-dashed border-line py-2 font-bold text-pen hover:border-pen">+ Add a line</button>
        </section>

        <section className={`${card} lg:col-span-2 xl:sticky xl:top-4 xl:col-span-1`}>
          <h2 className={h2}>Ask the client first</h2>
          {brief.questions.length === 0 && <p className="mt-1 text-soft">No open questions.</p>}
          <ol className="mt-2 grid gap-2">{brief.questions.map((q, n) => <li key={q.id} className="flex gap-2 border-b border-line pb-2">
            <span className="pt-1 text-lg font-extrabold text-pen">{n + 1}</span>
            <textarea aria-label={`Question ${n + 1}`} value={q.text} rows={1} maxLength={400} onFocus={() => pick(q.itemId)} onChange={e => change({ ...brief, questions: brief.questions.map(x => x.id === q.id ? { ...x, text: e.target.value } : x) })} className="field-sizing-content w-full resize-none rounded px-1 py-1 hover:bg-paper" />
            <button aria-label={`Remove question ${n + 1}`} onClick={() => change({ ...brief, questions: brief.questions.filter(x => x.id !== q.id) })} className="size-8 shrink-0 rounded-md text-lg text-soft hover:bg-paper hover:text-pink">&times;</button>
          </li>)}</ol>
        </section>
      </div>
    </>
  )
}
