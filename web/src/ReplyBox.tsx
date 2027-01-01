import { useEffect, useRef, useState } from 'react'
import { MAX_MESSAGE } from '../../shared/types.ts'

interface Props { count: number; onReply: (text: string) => Promise<string> }

/** The client answered: paste it here and the same brief is updated. */
export function ReplyBox({ count, onReply }: Props) {
  const [text, setText] = useState(''), [busy, setBusy] = useState(false), [slow, setSlow] = useState(false), [error, setError] = useState('')
  const here = useRef(true), box = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { here.current = true; return () => { here.current = false } }, [])
  async function update() {
    if (busy) return
    if (!text.trim()) { setError('Please paste the client\u2019s reply first.'); box.current?.focus(); return }
    setBusy(true); setError('')
    const timer = setTimeout(() => setSlow(true), 9000)
    const problem = await onReply(text.trim())
    clearTimeout(timer)
    if (!here.current) return
    setSlow(false); setBusy(false); setError(problem)
    if (!problem) setText('')
  }
  return (
    <section className="reply bg-pen p-5 text-white sm:p-6">
      <h2 className="display text-2xl font-bold">{count ? 'Another reply?' : 'Did the client reply?'}</h2>
      <p className="mt-1 text-white/90">Paste it here. This brief is updated, with quotes from the reply.</p>
      <label htmlFor="reply" className="sr-only">Paste the client&rsquo;s reply</label>
      <textarea id="reply" ref={box} value={text} disabled={busy} rows={4} aria-invalid={!!error} onChange={e => { setText(e.target.value); setError('') }}
        placeholder="Example: 1. Yes, UPI. 2. Around Rs. 15,000. 3. Before 20 January"
        className="mt-3 block w-full resize-y rounded-2xl bg-white p-3 text-ink placeholder:text-[#64749f]" />
      {text.length > MAX_MESSAGE && <p role="alert" className="mt-2 rounded-lg bg-white p-2 font-semibold text-pink">This reply is too long. Please remove {text.length - MAX_MESSAGE} characters.</p>}
      {error && <p role="alert" className="mt-2 rounded-lg bg-white p-2 font-semibold text-pink">{error}</p>}
      <button onClick={update} disabled={busy || text.length > MAX_MESSAGE} className="plate mt-4 w-full rounded-full bg-lime px-5 py-3 text-lg font-bold text-ink disabled:opacity-70">{busy ? 'Reading the reply\u2026' : 'Update the brief'}</button>
      <p role="status" className="mt-2 text-sm text-white/90">{busy && slow ? 'Still working. The free server may be waking up, which can take about a minute.' : 'The reply is sent to the same AI provider (Groq).'}</p>
    </section>
  )
}
