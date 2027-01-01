import { useState } from 'react'
import type { Brief } from '../../shared/types.ts'
import { askForPdf } from './request.ts'

/** Saves the brief as a PDF file. The server draws it and keeps nothing. */
export function PdfButton({ url, title, brief }: { url: string; title: string; brief: Brief }) {
  const [state, setState] = useState<'' | 'busy' | 'done'>('')
  const [error, setError] = useState('')
  async function save() {
    if (state === 'busy') return
    setState('busy'); setError('')
    const answer = await askForPdf(url, title, brief)
    if ('error' in answer) { setError(answer.error); setState(''); return }
    const link = document.createElement('a')
    link.href = URL.createObjectURL(answer.done)
    link.download = `${title.replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '') || 'brief'}.pdf`
    document.body.append(link); link.click(); link.remove()
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
    setState('done'); setTimeout(() => setState(''), 2500)
  }
  return <>
    <button onClick={save} className="rounded-full bg-white px-5 py-3 font-bold text-pen transition-colors hover:bg-lime hover:text-ink">
      <span aria-live="polite">{state === 'busy' ? 'Making the PDF\u2026' : state === 'done' ? 'Downloaded \u2713' : 'Download PDF'}</span>
    </button>
    {error && <p role="alert" className="basis-full rounded-lg bg-orange p-3 font-semibold text-ink">{error}</p>}
  </>
}
