import { useEffect, useRef, useState } from 'react'
import { briefText, deliverables, notIncluded, questionsText } from '../../shared/brief.ts'
import { MAX_MESSAGE, type Brief, type Item, type Status } from '../../shared/types.ts'
import { Account } from './Account.tsx'
import { CopyButton } from './CopyButton.tsx'
import { Drift } from './Drift.tsx'
import type { Draft } from './drafts.ts'
import { History } from './History.tsx'
import { Landing } from './Landing.tsx'
import { mergeReply, openPoints } from '../../shared/merge.ts'
import { changes, step, type Change } from '../../shared/history.ts'
import { Message } from './Message.tsx'
import { Nav } from './Nav.tsx'
import { Row } from './Row.tsx'
import { PdfButton } from './PdfButton.tsx'
import { ReplyBox } from './ReplyBox.tsx'
import { askForBrief, askForReply } from './request.ts'
import { SAMPLES } from './samples.ts'
import { Sorter } from './Sorter.tsx'
import { useDrafts } from './useDrafts.ts'
import { Versions, Changes } from './Versions.tsx'
import { use3D } from './useScene.ts'

const API = import.meta.env.VITE_API_URL ?? ''
const newId = () => Math.random().toString(36).slice(2, 10)
const card = 'rounded-[28px] bg-white p-5 sm:p-6'
const h2 = 'display text-2xl font-bold text-pen'

function titleFor(b: Brief) {
  const purpose = b.items.find(i => i.field === 'purpose' && i.status !== 'missing' && i.value)
  const greeting = /^(?:hi|hello|hey|dear|good (?:morning|afternoon|evening)|greetings|vanakkam|namaste)\b(?: (?:there|sir|madam|team|all))?[\s,!.]*/i
  const text = purpose && purpose.value.length > 8 ? purpose.value : b.message.trim().replace(greeting, '').split(/[.!?\n]/)[0]!.trim()
  if (!text) return 'Client request'
  return text.length > 40 ? text.slice(0, 38).trimEnd() + '\u2026' : text
}

export function App() {
  const { user, checking, watch, device, drafts, loading, problem, setDrafts, retry, moveIn, leave } = useDrafts()
  const home = user ? 'in your account' : 'on this device'
  // The page lives in the address (#history, #brief-abc), so the phone's Back button and refresh work.
  const [place, setPlace] = useState(() => location.hash.slice(1))
  const openId = place.startsWith('brief-') ? place.slice(6) : null
  const go = (to: string) => { location.hash = to; setPlace(to); setError(''); window.scrollTo(0, 0) }
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [slow, setSlow] = useState(false)
  const [reading, setReading] = useState('') // the message the AI is reading now
  const [able] = use3D(), [gaveUp, setGaveUp] = useState(false)
  const [error, setError] = useState('')
  const box = useRef<HTMLTextAreaElement>(null)
  const draft = drafts.find(d => d.id === openId)
  const latest = useRef(drafts)
  latest.current = drafts

  // The free server sleeps when unused. This wakes it while the person is still typing.
  useEffect(() => { fetch(`${API}/api/health`).catch(() => {}) }, [])
  useEffect(() => {
    const follow = () => setPlace(location.hash.slice(1))
    window.addEventListener('hashchange', follow)
    return () => window.removeEventListener('hashchange', follow)
  }, [])

  async function make() {
    if (busy) return
    const message = text.trim()
    if (!message) { setError('Please paste the client\u2019s message first.'); box.current?.focus(); return }
    setBusy(true); setError(''); setReading(message)
    if (able && !gaveUp) window.scrollTo(0, 0)
    const timer = setTimeout(() => setSlow(true), 9000)
    try {
      const answer = await askForBrief(`${API}/api/brief`, message)
      if ('error' in answer) { setError(answer.error); return }
      const d: Draft = { id: newId(), title: titleFor(answer.brief), at: Date.now(), brief: answer.brief }
      setDrafts(list => [d, ...list]); setText(''); go(`brief-${d.id}`)
    } finally { clearTimeout(timer); setSlow(false); setBusy(false) }
  }

  const put = (id: string, next: (d: Draft) => Brief) => setDrafts(list => list.map(d => d.id === id ? { ...d, brief: next(d) } : d))
  const change = (brief: Brief) => { if (openId) put(openId, d => brief.now !== d.brief.now ? brief : step(d.brief, brief, 'Your edits', Date.now(), d.at)) }
  /** Reads the client's reply and joins it to the open brief. Returns what went wrong, or an empty string. */
  async function reply(d: Draft, text: string, show: (c: Change[]) => void) {
    const answer = await askForReply(`${API}/api/reply`, { message: text, open: openPoints(d.brief), projectType: d.brief.projectType })
    if ('error' in answer) return answer.error
    // The person may have changed or deleted the brief while the AI was reading.
    const now = latest.current.find(x => x.id === d.id)
    if (!now) return ''
    const at = Date.now(), next = mergeReply(now.brief, text, answer.done, at, newId)
    const brief = step(now.brief, next, next.replies!.length > 1 ? `Client\u2019s reply ${next.replies!.length}` : 'Client\u2019s reply', at, now.at)
    put(d.id, () => brief)
    show(changes(now.brief.items, next.items))
    return ''
  }
  const startNew = () => { go('new'); setTimeout(() => box.current?.focus()) }
  const remove = (d: Draft) => {
    if (!confirm(`Delete the draft \u201c${d.title}\u201d ${user ? 'from your account' : 'from this device'}?`)) return
    setDrafts(list => list.filter(x => x.id !== d.id))
    if (d.id === openId) go('history')
  }
  const removeAll = () => {
    if (confirm(`Delete all ${drafts.length} briefs ${home}? This cannot be undone.`)) setDrafts(() => [])
  }

  const nav = <Nav place={place} user={user?.name ?? null} count={drafts.length} go={go} onNew={startNew} />
  if (!place) return <>{nav}<Landing onStart={startNew} onSample={t => { setText(t); startNew() }} /></>

  // From "reading" to the finished brief, the scene stays on screen and plays on.
  const shown = draft?.brief.message ?? (busy && place === 'new' ? reading : '')
  const film = able && !gaveUp && !!shown
  return (
    <div className="room room-focus relative min-h-svh overflow-x-clip bg-fixed text-white">
      {nav}
      {!film && !draft && <Drift />}
      <main className="relative pt-24 sm:pt-28">
        <div className="mx-auto w-full max-w-[1320px] px-4 sm:px-6">
        {problem && <p role="alert" className="mb-4 rounded-2xl bg-orange p-4 text-ink">{{
          device: 'This browser is not saving drafts. Copy your brief before you close the page.',
          load: 'We could not open your saved briefs. You can still make new ones.',
          save: 'Your last changes are not saved in your account yet. We keep trying. Please leave this page open.',
        }[problem]}{problem !== 'device' && <button onClick={retry} className="ml-2 font-bold underline">Try again</button>}</p>}
        {draft
          ? <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0"><h1 className="display text-4xl leading-none font-bold break-words sm:text-5xl">{draft.title}</h1><p className="mt-2 text-white/85">Draft for your review. Nothing is sent to the client.</p>
                {draft.brief.items.length > 0 && draft.brief.items.every(i => i.status === 'missing') && <p role="status" className="mt-3 rounded-lg bg-orange p-3 font-semibold text-ink">We found no project details in this message. Check that you pasted the right text.</p>}</div>
              <div className="flex flex-wrap gap-2">
                <button onClick={() => { const box = document.getElementById('reply'); box?.scrollIntoView({ block: 'center', behavior: 'smooth' }); box?.focus({ preventScroll: true }) }} className="rounded-full border-2 border-white px-5 py-2.5 font-bold transition-colors hover:bg-white hover:text-pen">Add client&rsquo;s reply</button>
                {draft.brief.questions.some(q => q.text.trim()) && <CopyButton label="Copy questions" text={questionsText(draft.brief)} />}
                <PdfButton url={`${API}/api/pdf`} title={draft.title} brief={draft.brief} />
                <CopyButton main label="Copy brief" text={briefText(draft.brief, draft.title)} />
              </div>
            </div>
          : film ? null
          : loading && place !== 'account' && place !== 'new' ? <p role="status" className="p-8 text-center text-lg">Opening your saved briefs&hellip;</p>
          : place === 'account' ? (checking ? null : <Account user={user} ready={!loading && problem !== 'load'} onDevice={device.length} inAccount={drafts.length} watch={watch} moveIn={moveIn} leave={leave} onDone={() => go('history')} />)
          : place === 'history' ? <History user={user} onDevice={device.length} onAccount={() => go('account')} drafts={drafts} onOpen={id => go(`brief-${id}`)} onDelete={remove} onDeleteAll={removeAll} onNew={startNew} />
          : <section className="mx-auto max-w-3xl pb-16 sm:pt-4">
              <h1 className="display pearl text-center text-[clamp(2.6rem,7vw,5rem)] leading-[0.95] font-bold text-balance">What did your client write?</h1>
              <p className="mx-auto mt-4 max-w-[46ch] text-center text-lg text-balance text-white/90">You get back what they really said, what is unclear, what is missing, and the questions to ask.</p>
              <form onSubmit={e => { e.preventDefault(); void make() }} className="mt-8">
                <label htmlFor="message" className="sr-only">Paste the client&rsquo;s message</label>
                <div className={`message bubble3d border-4 bg-white p-2 transition-colors focus-within:border-lime ${error ? 'border-[#ff7aa8]' : 'border-white'}`}>
                <textarea id="message" ref={box} value={text} disabled={busy} onChange={e => { setText(e.target.value); setError('') }} rows={7}
                  aria-describedby="privacy count" aria-invalid={!!error}
                  onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void make() } }}
                  placeholder="Example: Hi, we need a nice website for our shop, quickly please..."
                  className="block w-full resize-y rounded-[20px_20px_20px_2px] bg-transparent p-3 text-xl leading-9 text-ink outline-none placeholder:text-[#64749f] sm:p-4" />
                </div>
                <div className="mt-3 flex flex-wrap justify-between gap-2 text-white/85">
                  <p id="privacy" className="max-w-[62ch]">The text is sent to an AI provider (Groq) to be read. Remove phone numbers, addresses and other private details first.</p>
                  <p id="count" className={text.length > MAX_MESSAGE ? 'rounded bg-white px-1.5 font-bold text-pink' : ''}>{text.length} / {MAX_MESSAGE}</p>
                </div>
                {text.length > MAX_MESSAGE && <p role="alert" className="mt-3 rounded-lg border border-[#d6336c] bg-[#fff0f5] p-3 font-semibold text-pink">This message is too long. Please remove {text.length - MAX_MESSAGE} characters.</p>}
                {error && <p role="alert" className="mt-3 rounded-lg border border-[#d6336c] bg-[#fff0f5] p-3 font-semibold text-pink">{error}</p>}
                <button disabled={busy || text.length > MAX_MESSAGE} className="plate mx-auto mt-6 block w-full rounded-full bg-lime px-9 py-4 text-xl font-bold text-ink disabled:opacity-70 sm:w-auto">{busy ? 'Reading and checking\u2026' : 'Make the brief'}</button>
                {busy && <div aria-hidden className="sorting mt-6 flex justify-center gap-3"><i className="bg-lime" /><i className="bg-orange" /><i className="border-3 border-white" /></div>}
                <p role="status" className="mt-3 min-h-6 text-center">{busy && (slow ? 'Still working. The free server may be waking up, which can take about a minute.' : 'Finding details, then checking every quote against the message.')}</p>
              </form>
              <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
                <span>No message yet? Try one:</span>
                {SAMPLES.map(s => <button key={s.name} disabled={busy} onClick={() => { setText(s.text); setError(''); box.current?.focus() }} className="rounded-full bg-white/15 px-4 py-2 font-semibold hover:bg-white hover:text-pen">{s.name}</button>)}
              </div>
              <dl className="mt-12 grid gap-4 sm:grid-cols-3">
                <div><dt><mark className="confirmed font-bold text-ink">Confirmed</mark></dt><dd className="mt-1.5 text-white/90">The client said it. You see the exact words.</dd></div>
                <div><dt><mark className="unclear font-bold text-ink">Unclear</mark></dt><dd className="mt-1.5 text-white/90">The client said it, but it can mean many things.</dd></div>
                <div><dt><span className="rounded border-2 border-white px-1 font-bold">Missing</span></dt><dd className="mt-1.5 text-white/90">The client never said it. We ask, never guess.</dd></div>
              </dl>
            </section>}
        </div>
        {film && <Sorter key={shown} message={shown} brief={draft?.brief ?? null} slow={slow} off={() => setGaveUp(true)}
          onStatus={(id, status) => draft && change(patched(draft.brief, id, { status }))}
          onOpen={id => document.querySelector<HTMLElement>(`#line-${id} textarea`)?.focus()} />}
        {draft && <BriefView key={draft.id} draft={draft} change={change} film={film} reply={reply} />}
      </main>
    </div>
  )
}

const patched = (brief: Brief, id: string, patch: Partial<Item>): Brief => ({ ...brief, items: brief.items.map(i => i.id === id ? { ...i, ...patch, edited: true } : i) })

interface ViewProps { draft: Draft; change: (b: Brief) => void; film: boolean; reply: (d: Draft, text: string, show: (c: Change[]) => void) => Promise<string> }

function BriefView({ draft, change, film, reply }: ViewProps) {
  const { brief } = draft
  const [news, setNews] = useState<Change[] | null>(null)
  const newsBox = useRef<HTMLElement>(null)
  useEffect(() => { newsBox.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }) }, [news])
  const [active, setActive] = useState<string | null>(null)
  const count = (s: Status) => brief.items.filter(i => i.status === s).length
  const todo = deliverables(brief.items), refused = notIncluded(brief.items)
  const setItems = (items: Item[]) => change({ ...brief, items })

  const pick = (id: string, scroll = false) => {
    setActive(id)
    if (scroll) document.getElementById(`line-${id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }
  const edit = (id: string, patch: Partial<Item>) => change(patched(brief, id, patch))
  const removeItem = (id: string) => change({ ...brief, items: brief.items.filter(i => i.id !== id), questions: brief.questions.filter(q => q.itemId !== id) })
  const addLine = (value = '') => {
    const id = newId()
    setItems([...brief.items, { id, field: 'other', label: '', value, status: 'unclear', quote: '', start: null, end: null, reason: '', edited: true }])
    setActive(id)
    setTimeout(() => document.querySelector<HTMLInputElement>(`#line-${id} input`)?.focus())
  }

  return (
    <div className={`sheet relative rounded-t-[36px] bg-paper text-ink sm:rounded-t-[56px] ${film ? '' : 'mt-8'}`}>
      <div className="mx-auto max-w-[1320px] px-3 pt-8 pb-16 sm:px-6 sm:pt-12">
      {film ? <p className="sr-only">{count('confirmed')} confirmed, {count('unclear')} unclear, {count('missing')} missing.</p>
        : <div className="deal mb-6 grid grid-cols-3 gap-3">{([['confirmed', 'Confirmed', 'bg-lime shadow-[0_5px_0_#86ad2c]'], ['unclear', 'Unclear', 'bg-orange shadow-[0_5px_0_#c97a22]'], ['missing', 'Missing', 'border-2 border-dashed border-[#d6336c] bg-white text-pink']] as const).map(([s, name, look]) =>
            <p key={s} className={`rounded-2xl px-3 py-2 font-bold sm:px-4 ${look}`}><span className="display block text-4xl font-bold">{count(s)}</span>{name}</p>)}</div>}
      <div className="flex flex-wrap items-baseline gap-x-8 gap-y-1 px-2 text-soft">
        <p className="font-bold text-ink">Checked by code, not by AI</p>
        <ul className="flex flex-wrap gap-x-8 gap-y-1">
          <li>{'\u2713'} Every quote shown was found in the client&rsquo;s words</li>
          <li>{brief.unused.length ? `! ${brief.unused.length} of ${brief.sentenceCount} sentences not used: please check below` : '\u2713 No sentence with details was skipped'}</li>
          {brief.rejected.length > 0 && <li>{'\u2713'} {brief.rejected.length} AI suggestion{brief.rejected.length > 1 ? 's' : ''} removed: not the client&rsquo;s words</li>}
        </ul>
      </div>

      {news && <section ref={newsBox} role="status" className="mt-6 rounded-[28px] border-4 border-lime bg-white p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <h2 className={h2}>{news.length ? `The reply changed ${news.length} ${news.length === 1 ? 'line' : 'lines'}` : 'No line changed'}</h2>
          <button onClick={() => setNews(null)} aria-label="Close" className="size-9 shrink-0 rounded-full bg-paper text-xl leading-none text-soft hover:text-ink">&times;</button>
        </div>
        {news.length ? <div className="mt-3"><Changes list={news} /></div> : <p className="mt-1">We found no new details in this reply. It is saved with the brief, so you can read it again.</p>}
      </section>}

      <div className="mt-6 grid items-start gap-4 lg:grid-cols-2 xl:grid-cols-[1fr_1.45fr_1fr]">
        <div className="grid gap-4 xl:sticky xl:top-24">
          <section className="message bg-white p-5 sm:p-6"><h2 className={h2}>Client&rsquo;s message</h2><div className="mt-2"><Message brief={brief} active={active} onPick={id => pick(id, true)} /></div>
            {brief.replies?.map((r, n) => <div key={r.at} className="mt-4 border-t border-line pt-3"><h3 className="font-bold text-pen">Client&rsquo;s reply{brief.replies!.length > 1 ? ` ${n + 1}` : ''}</h3><Message brief={brief} from={n + 1} active={active} onPick={id => pick(id, true)} /></div>)}
            <p className="mt-2 text-sm text-soft">Text without a colour was not used in the brief.</p></section>
          {brief.unused.length > 0 && <section className={`${card} ring-3 ring-pen`}>
            <h2 className={h2}>Not used: please check</h2>
            <p className="text-sm text-soft">No line uses these sentences. Add any that matter.</p>
            <ul className="mt-2 grid gap-2">{brief.unused.map(u => <li key={`${u.from ?? 0}-${u.start}`} className="rounded-lg bg-paper p-2"><p>&ldquo;{u.text}&rdquo;</p>
              <div className="mt-1 flex gap-4 text-sm font-bold text-pen">
                <button className="underline" onClick={() => {
                  const id = newId()
                  change({ ...brief, unused: brief.unused.filter(x => x !== u), items: [...brief.items, { id, field: 'other', label: 'From the message', value: u.text, status: 'unclear', quote: u.text, start: u.start, end: u.end, ...(u.from && { from: u.from }), reason: 'You added this sentence.' }] })
                  setActive(id)
                }}>Add to brief</button>
                <button className="underline" onClick={() => change({ ...brief, unused: brief.unused.filter(x => x !== u) })}>Not needed</button>
              </div></li>)}</ul>
          </section>}
          <section className={card}>
            <h2 className={h2}>Deliverables checklist</h2>
            {todo.length ? <ul className="mt-2 grid gap-1">{todo.map(i => <li key={i.id} className="flex gap-2"><span aria-hidden className="mt-1 size-4 shrink-0 rounded border-2 border-pen" />{i.value}</li>)}</ul>
              : <p className="mt-1 text-soft">Nothing is confirmed yet. Ask the questions first.</p>}
            {refused.length > 0 && <div className="mt-4 border-t border-line pt-3">
              <h3 className="font-bold">Not included</h3>
              <p className="text-sm text-soft">The client does not want these.</p>
              <ul className="mt-1 grid gap-1">{refused.map((name, n) => <li key={n} className="flex gap-2"><span aria-hidden className="font-bold text-pink">&times;</span>{name}</li>)}</ul>
            </div>}
          </section>
        </div>

        <section className={card}>
          <div className="flex items-baseline justify-between"><h2 className={h2}>Draft brief</h2><span className="text-sm text-soft">Click any line to edit</span></div>
          <ul className="mt-3 grid gap-2">{brief.items.map(i => <Row key={i.id} item={i} active={active === i.id} onPick={() => pick(i.id)} onChange={p => edit(i.id, p)} onRemove={() => removeItem(i.id)} />)}</ul>
          <button onClick={() => addLine()} className="mt-3 w-full rounded-2xl border-2 border-dashed border-line py-3 font-bold text-pen hover:border-pen">+ Add a line</button>
        </section>

        <div className="grid gap-4 lg:col-span-2 xl:col-span-1">
        <section className={card}>
          <h2 className={h2}>Ask the client first</h2>
          {brief.questions.length === 0 && <p className="mt-1 text-soft">No open questions.</p>}
          <ol className="mt-2 grid gap-2">{brief.questions.map((q, n) => <li key={q.id} className="flex gap-2 border-b border-line pb-2">
            <span className="pt-1 text-lg font-extrabold text-pen">{n + 1}</span>
            <textarea aria-label={`Question ${n + 1}`} value={q.text} rows={1} maxLength={400} onFocus={() => pick(q.itemId)} onChange={e => change({ ...brief, questions: brief.questions.map(x => x.id === q.id ? { ...x, text: e.target.value } : x) })} className="field-sizing-content w-full resize-none rounded px-1 py-1 hover:bg-paper" />
            <button aria-label={`Remove question ${n + 1}`} onClick={() => change({ ...brief, questions: brief.questions.filter(x => x.id !== q.id) })} className="size-8 shrink-0 rounded-md text-lg text-soft hover:bg-paper hover:text-pink">&times;</button>
          </li>)}</ol>
        </section>
        <ReplyBox count={brief.replies?.length ?? 0} onReply={text => reply(draft, text, setNews)} />
        </div>
      </div>
      <Versions brief={brief} madeAt={draft.at} change={b => { setNews(null); change(b) }} />
      </div>
    </div>
  )
}
