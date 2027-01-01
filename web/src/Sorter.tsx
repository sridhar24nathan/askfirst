import { useEffect, useRef, useState } from 'react'
import type { Brief, Item, Status } from '../../shared/types.ts'
import type { Piece } from './scene.ts'
import { useScene } from './useScene.ts'

const LENGTH = 4300 // how long the sorting takes, in ms
const short = (text: string) => { const t = text.replace(/\s+/g, ' ').trim(); return t.length > 25 ? t.slice(0, 24).trimEnd() + '\u2026' : t }

interface Props {
  message: string
  /** Not there yet while the AI is still reading. */
  brief: Brief | null
  slow: boolean
  onStatus: (id: string, status: Status) => void
  onOpen: (id: string) => void
  off: () => void
}

/** The visitor's own message as a 3D scene: it floats while the AI reads, then its words sort themselves. */
export function Sorter({ message, brief, slow, onStatus, onOpen, off }: Props) {
  const began = useRef(0), first = useRef(new Map<string, { value: string; text: string }>())
  const [picked, setPicked] = useState(''), [plays, setPlays] = useState(0)

  /** A block shows the client's words until a person changes the line. */
  const toPiece = (i: Item): Piece => {
    if (i.status === 'missing') return { id: i.id, kind: 'missing', text: short(i.label || 'New line') }
    if (!first.current.has(i.id)) first.current.set(i.id, { value: i.value, text: i.edited ? i.value : i.quote || i.value })
    const was = first.current.get(i.id)!
    return { id: i.id, kind: i.status, text: short((i.value === was.value ? was.text : i.value) || i.label || 'New line'), ...(!i.edited && !i.from && i.start !== null && i.end !== null && { start: i.start, end: i.end }) }
  }
  const latest = useRef<Piece[]>([])
  latest.current = brief ? [...brief.items].sort((a, b) => Number(!!b.edited) - Number(!!a.edited)).map(toPiece) : [] // changed lines first, so you see them land

  const { canvas, stage } = useScene(true, off, (el, engine) => {
    if (latest.current.length) began.current = performance.now() + 900
    return engine.startScene(el, {
      message, pieces: latest.current, film: false, onPick: setPicked,
      progress: () => began.current ? Math.min(1, Math.max(0, (performance.now() - began.current) / LENGTH)) : 0,
    })
  })
  useEffect(() => {
    if (!brief || !stage.current) return
    stage.current.set(latest.current)
    began.current ||= performance.now() + 250
  }, [brief?.items])

  const item = brief?.items.find(i => i.id === picked)
  const question = brief?.questions.find(q => q.itemId === picked)
  const choice = (on: boolean) => `rounded-full px-4 py-2 font-bold ${on ? 'text-ink' : 'bg-paper text-soft hover:text-ink'}`
  return (
    <section aria-label="Your message, sorted" className="relative h-[clamp(430px,66svh,700px)]">
      <canvas ref={canvas} aria-hidden className="fade-end absolute inset-0 size-full touch-pan-y" />
      {!brief && <p role="status" className="display absolute inset-x-4 bottom-[5%] text-center text-2xl font-bold text-balance sm:text-3xl">{slow ? 'Still working. The free server may be waking up, which can take about a minute.' : 'Reading every word\u2026'}</p>}
      {brief && !item && <div key={plays} className="late absolute inset-x-4 bottom-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-white/90 sm:bottom-5">
        <span className="max-sm:hidden">Click a block to change it</span><span className="sm:hidden">Tap a block to change it</span>
        <button onClick={() => { began.current = performance.now() + 500; setPlays(n => n + 1) }} className="rounded-full bg-white/15 px-4 py-1.5 font-semibold hover:bg-white/25">Play again</button>
      </div>}
      {item && <div role="dialog" aria-label={item.label} className="rise absolute inset-x-3 bottom-3 mx-auto max-w-xl rounded-[28px] bg-white p-5 text-ink shadow-[0_30px_60px_-20px_rgb(3_17_92/0.8)] sm:bottom-5">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="display truncate text-xl font-bold">{item.label || 'New line'}</p>
            <p className="mt-0.5 line-clamp-3 text-soft">{item.status === 'missing' ? question?.text ?? 'The client never said this.' : item.quote && !item.edited ? <>Client {item.from ? 'replied' : 'wrote'}: &ldquo;{item.quote}&rdquo;</> : item.value}</p>
          </div>
          <button onClick={() => setPicked('')} aria-label="Close" className="size-9 shrink-0 rounded-full bg-paper text-xl leading-none text-soft hover:text-ink">&times;</button>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {item.status !== 'missing' && <>
            <button aria-pressed={item.status === 'confirmed'} onClick={() => item.status !== 'confirmed' && onStatus(item.id, 'confirmed')} className={`${choice(item.status === 'confirmed')} ${item.status === 'confirmed' ? 'bg-lime' : ''}`}>Confirmed</button>
            <button aria-pressed={item.status === 'unclear'} onClick={() => item.status !== 'unclear' && onStatus(item.id, 'unclear')} className={`${choice(item.status === 'unclear')} ${item.status === 'unclear' ? 'bg-orange' : ''}`}>Unclear</button>
          </>}
          <button onClick={() => { setPicked(''); onOpen(item.id) }} className="ml-auto rounded-full bg-pen px-4 py-2 font-bold text-white hover:bg-deep">{item.status === 'missing' ? 'Fill it in' : 'Edit this line'}</button>
        </div>
      </div>}
    </section>
  )
}
