import { useEffect, useRef, useState } from 'react'
import { SAMPLES } from './samples.ts'
import type { Kind } from './scene.ts'
import { GROUPS, MESSAGE, PIECES, QUESTIONS } from './story.ts'
import { use3D, useScene } from './useScene.ts'

const LOOK: Record<Kind, string> = { confirmed: 'bg-lime text-ink', unclear: 'bg-orange text-ink', missing: 'ring-2 ring-inset ring-white text-white' }
const button = 'plate inline-block rounded-full bg-lime px-8 py-4 text-lg font-bold text-ink'
const big = 'display text-[clamp(2.3rem,5.6vw,5rem)] leading-[0.95] font-bold text-balance'
/** All of these are on the fixed list in server/vague.ts. */
const VAGUE = ['modern', 'simple', 'ASAP', 'nice', 'not too costly', 'clean', 'quickly', 'premium', 'eye-catching', 'soon', 'professional', 'cool']

const SCENES = [
  ['It picks out the client\u2019s exact words.', 'Code checks that every quote is really in the message.'],
  ['Clear words are confirmed. Vague words are not.', '\u201cModern\u201d could mean anything, so it stays unclear.'],
]

export function Landing({ onStart, onSample }: { onStart: () => void; onSample: (text: string) => void }) {
  const [able] = use3D(), [gone, setGone] = useState(false), film = able && !gone
  const [step, setStep] = useState(0)
  const track = useRef<HTMLElement>(null)
  const at = () => {
    const box = track.current!.getBoundingClientRect()
    return Math.min(1, Math.max(0, -box.top / (box.height - innerHeight)))
  }
  const { canvas } = useScene(film, () => setGone(true), (el, engine) => engine.startScene(el, { message: MESSAGE, pieces: PIECES, progress: at, film: true }))
  useEffect(() => {
    if (!film) return
    const follow = () => { const p = at(); setStep(p < 0.1 ? 0 : p < 0.44 ? 1 : p < 0.7 ? 2 : 3) }
    addEventListener('scroll', follow, { passive: true })
    follow()
    return () => removeEventListener('scroll', follow)
  }, [film])
  const scene = (n: number) => `transition-[opacity,visibility,translate] duration-500 ${step === n ? '' : 'invisible translate-y-3 opacity-0'}`

  return (
    <div className="bg-pen text-white">
      <main>
        <section ref={track} className={`room-focus ${film ? 'relative h-[480svh]' : 'relative'}`}>
          <div className={`room ${film ? 'sticky top-0 h-svh overflow-hidden' : 'pb-20'}`}>
            {film && <canvas ref={canvas} aria-hidden className="absolute inset-0 size-full" />}
            <div className={`relative z-10 mx-auto max-w-[1400px] px-4 sm:px-8 ${film ? 'pointer-events-none h-full' : ''}`}>
              <div className={`text-center ${film ? `absolute inset-x-4 top-[max(84px,13svh)] sm:inset-x-8 ${step === 0 ? 'pointer-events-auto' : ''} ${scene(0)}` : 'pt-32 pb-14'}`}>
                <h1 className="display pearl text-[clamp(2.4rem,min(7.4vw,11.5svh),7rem)] leading-[0.93] font-bold text-balance">Your client said &ldquo;modern&rdquo;. What did they mean?</h1>
                <p className="mx-auto mt-4 max-w-[46ch] text-lg leading-snug text-balance text-white/90 sm:text-xl">Paste their message. See what they really said, what is unclear and what is missing. Then send back the right questions.</p>
                <button onClick={onStart} className={`${button} mt-5 sm:mt-7`}>Make a brief</button>
              </div>
              {film && <>
                {SCENES.map(([head, text], i) => <div key={head} className={`absolute inset-x-4 bottom-[7svh] sm:inset-x-8 ${scene(i + 1)}`}>
                  <p className="display max-w-[17ch] text-[clamp(2rem,4.4vw,4.1rem)] leading-[0.95] font-bold">{head}</p><p className="mt-3 text-lg text-white/90">{text}</p></div>)}
                <div className={`absolute inset-x-4 bottom-[5svh] sm:inset-x-8 sm:flex sm:items-end sm:justify-between ${step === 3 ? 'pointer-events-auto' : ''} ${scene(3)}`}>
                  <div><p className="display max-w-[17ch] text-[clamp(2rem,4.4vw,4.1rem)] leading-[0.95] font-bold">What nobody said becomes a question.</p><p className="mt-3 text-lg text-white/90 max-sm:hidden">AskFirst never fills the gaps with a guess.</p></div>
                  <button onClick={onStart} className={`${button} mt-4 shrink-0`}>Make a brief</button>
                </div>
              </>}
            </div>
            <Still hidden={film} />
          </div>
        </section>

        <section className="relative z-10 overflow-hidden bg-paper py-20 text-ink sm:py-32">
          <h2 className="sr-only">Words that are never confirmed</h2>
          <p className="sr-only">{VAGUE.join(', ')}</p>
          <div aria-hidden className="strip display text-[clamp(4rem,12vw,11rem)] leading-none font-bold whitespace-nowrap">{[0, 1].map(n =>
            <span key={n}>{VAGUE.map((w, i) => <span key={w} className={`mr-[0.45em] ${i % 2 ? 'text-[#b4c5f7]' : ''}`}>{w}</span>)}</span>)}</div>
          <p className="mx-auto mt-10 max-w-[40ch] px-4 text-center text-xl text-balance text-soft sm:text-2xl">These words sound clear, but they can mean almost anything. AskFirst never marks them as confirmed until you do.</p>
        </section>

        <section className="bg-paper px-3 pb-20 text-ink sm:px-6 sm:pb-32">
          <h2 className={`${big} mx-auto max-w-[14ch] text-center`}>The AI reads. Code checks. You decide.</h2>
          <div className="stagecraft mx-auto mt-12 grid max-w-[1320px] gap-4 sm:mt-16 lg:grid-cols-3">
            <article className="flex flex-col rounded-[40px] bg-white p-7 sm:p-9">
              <h3 className="display text-3xl leading-tight font-bold">It reads for details</h3>
              <p className="mt-2 text-lg text-soft">The AI must show the client&rsquo;s own words for everything it finds.</p>
              <p className="message mt-auto bg-paper p-5 text-xl leading-9 font-semibold max-lg:mt-8">I need a logo in <mark className="confirmed">black and yellow</mark>. My budget is <mark className="confirmed">Rs. 4000</mark>. It should look <mark className="unclear">premium</mark>.</p>
            </article>
            <article className="room flex flex-col rounded-[40px] p-7 text-white sm:p-9">
              <h3 className="display text-3xl leading-tight font-bold">Code throws out guesses</h3>
              <p className="mt-2 text-lg text-white/90">If a quote is not in the message, it never reaches your brief.</p>
              <dl className="mt-auto grid gap-3 pt-10 font-semibold text-ink">
                <div className="rounded-2xl bg-lime px-5 py-3.5"><dt className="text-lg">&ldquo;Rs. 4000&rdquo;</dt><dd className="font-normal">Found in the message. Kept.</dd></div>
                <div className="rounded-2xl px-5 py-3.5 text-white ring-2 ring-white ring-inset"><dt className="text-lg line-through decoration-2">&ldquo;Ready in two weeks&rdquo;</dt><dd className="font-normal">The client never said it. Removed.</dd></div>
              </dl>
            </article>
            <Decide />
          </div>
        </section>

        <section className="bg-white text-ink">
          <div className="mx-auto grid max-w-[1320px] gap-12 px-4 py-20 sm:px-8 sm:py-32 lg:grid-cols-[1fr_1.15fr] lg:items-center lg:gap-16">
            <div>
              <h2 className={big}>You send this back.</h2>
              <p className="mt-6 max-w-[42ch] text-xl text-soft">These are four of the questions AskFirst wrote for the bakery. Change any of them, copy them, and paste them into WhatsApp or email. Nothing goes to your client until you send it.</p>
            </div>
            <div className="tip">
              <div className="reply relative bg-lime p-7 shadow-[0_12px_0_#86ad2c,0_60px_70px_-34px_rgb(13_34_102/0.6)] sm:p-11">
                <p className="text-xl">Thanks! Before I quote a price, could you tell me:</p>
                <ol className="mt-5 grid list-decimal gap-4 pl-7 text-xl font-semibold sm:text-2xl">{QUESTIONS.map(q => <li key={q} className="pl-1">{q}</li>)}</ol>
              </div>
            </div>
          </div>
          <p className="mx-auto max-w-[80ch] px-4 pb-20 text-center text-lg text-balance text-soft sm:pb-28">Tested on 37 made-up requests. On the 25 we improved it with, the latest run got 126 of 128 labels right. On 12 it had never seen, it got 54 of 59. It still makes mistakes, so read the brief before you use it. <a className="font-semibold text-pen underline" href="https://github.com/sridhar24nathan/askfirst#testing">See the test results</a></p>
        </section>

        <section className="room room-focus">
          <div className="mx-auto max-w-[1200px] px-4 py-28 text-center sm:px-8 sm:py-40">
            <h2 className="display pearl mx-auto max-w-[12ch] text-[clamp(3rem,9vw,8rem)] leading-[0.92] font-bold text-balance">Got a vague message right now?</h2>
            <button onClick={onStart} className={`${button} mt-10 text-xl`}>Make a brief</button>
            <p className="mt-10 text-lg">Free, and no login needed. Or try one of ours:</p>
            <div className="mt-3 flex flex-wrap justify-center gap-3">{SAMPLES.map(s => <button key={s.name} onClick={() => onSample(s.text)} className="rounded-full bg-white/15 px-5 py-3 font-bold transition-colors hover:bg-white hover:text-pen">{s.name}</button>)}</div>
          </div>
        </section>
      </main>
      <footer className="room-focus bg-deep">
        <div className="mx-auto flex max-w-[1320px] flex-wrap justify-between gap-x-8 gap-y-3 px-4 py-8 text-white/85 sm:px-8">
          <p>Made by team Synaptec for the MeetAndHack Hackathon.</p>
          <p>Messages are read by an AI provider (Groq). Remove private details first. <a className="underline" href="https://github.com/sridhar24nathan/askfirst">View the code</a></p>
        </div>
      </footer>
    </div>
  )
}

/** A small working copy of what the real page does. */
function Decide() {
  const [sure, setSure] = useState(false)
  return (
    <article className="flex flex-col rounded-[40px] bg-white p-7 sm:p-9">
      <h3 className="display text-3xl leading-tight font-bold">You have the last word</h3>
      <p className="mt-2 text-lg text-soft">Change any label or line. Your edits are marked as yours. Try it:</p>
      <div className="mt-auto pt-10">
        <p className="flip h-20" data-sure={sure}><span className="bg-orange">premium</span><span className="bg-lime">premium</span></p>
        <div className="mt-6 flex gap-2">{[['Unclear', false], ['Confirmed', true]].map(([name, on]) =>
          <button key={String(name)} aria-pressed={sure === on} onClick={() => setSure(on as boolean)} className={`flex-1 rounded-full py-3 font-bold transition-colors ${sure === on ? 'bg-pen text-white' : 'bg-paper text-soft hover:text-ink'}`}>{name}</button>)}</div>
      </div>
    </article>
  )
}

/** The same story without motion: shown when the 3D scene is off, and always there for screen readers. */
function Still({ hidden }: { hidden: boolean }) {
  const kindOf = new Map(PIECES.filter(p => p.kind !== 'missing').map(p => [p.text, p.kind]))
  const parts = MESSAGE.split(new RegExp(`(${[...kindOf.keys()].join('|')})`))
  return (
    <div className={hidden ? 'sr-only' : 'mx-auto grid max-w-[1400px] gap-8 px-4 sm:px-8 lg:grid-cols-[1fr_1.6fr] lg:items-center'}>
      <p className="message bubble3d max-w-md bg-white p-6 text-xl leading-relaxed font-semibold text-ink">{parts.map((x, i) => kindOf.has(x) ? <mark key={i} className={kindOf.get(x)}>{x}</mark> : x)}</p>
      <div className="grid gap-6 sm:grid-cols-3">{(Object.keys(GROUPS) as Kind[]).map(k => <div key={k}>
        <h2 className="display text-2xl font-bold">{GROUPS[k].title}</h2>
        <ul className="mt-3 grid justify-items-start gap-2">{GROUPS[k].items.map(t => <li key={t} className={`rounded-lg px-3 py-1.5 font-semibold ${LOOK[k]}`}>{t}</li>)}</ul>
      </div>)}</div>
    </div>
  )
}
