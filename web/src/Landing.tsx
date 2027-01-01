import { useEffect, useRef, useState } from 'react'
import { SAMPLES } from './samples.ts'
import { GROUPS, LINES, QUESTIONS, type Kind } from './story.ts'

const LOOK: Record<Kind, string> = { confirmed: 'bg-lime text-ink', unclear: 'bg-orange text-ink', missing: 'ring-2 ring-inset ring-white text-white' }
const button = 'plate inline-block rounded-xl bg-lime px-6 py-3.5 text-lg font-bold text-ink'

/** The cinematic version needs WebGL and a visitor who has not asked for less motion. */
function canPlay() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return false
  try { return !!document.createElement('canvas').getContext('webgl2') } catch { return false }
}

interface Props { onStart: () => void; onSample: (text: string) => void; onHistory: () => void; onAccount: () => void; user: string | null; count: number }

export function Landing({ onStart, onSample, onHistory, onAccount, user, count }: Props) {
  const [film, setFilm] = useState(canPlay)
  const [step, setStep] = useState(0)
  const track = useRef<HTMLElement>(null), canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    if (!film) return
    const at = () => {
      const box = track.current!.getBoundingClientRect(), room = box.height - innerHeight
      return Math.min(1, Math.max(0, -box.top / room))
    }
    const follow = () => { const p = at(); setStep(p < 0.1 ? 0 : p < 0.44 ? 1 : p < 0.7 ? 2 : 3) }
    addEventListener('scroll', follow, { passive: true })
    follow()
    let stop = () => {}, left = false
    const lost = () => setFilm(false), stage = canvas.current!
    stage.addEventListener('webglcontextlost', lost) // a weak device gave up: show the still version
    // The words on the page come first. The 3D engine follows, and its text waits for the font.
    Promise.all([import('./scene.ts'), document.fonts.load('600 100px "Familjen Grotesk Variable"')])
      .then(([m]) => { if (!left && canvas.current) stop = m.startScene(canvas.current, at).stop })
      .catch(() => setFilm(false))
    return () => { left = true; stage.removeEventListener('webglcontextlost', lost); stop(); removeEventListener('scroll', follow) }
  }, [film])

  const scene = (n: number) => `transition-[opacity,visibility,translate] duration-500 ${step === n ? '' : 'invisible translate-y-3 opacity-0'}`

  return (
    <div className="bg-pen text-white">
      <header className="absolute inset-x-0 top-0 z-20 mx-auto flex max-w-[1400px] items-center justify-between px-4 py-4 sm:px-8">
        <p className="display text-2xl font-bold">AskFirst</p>
        <nav className="flex items-center gap-1 font-semibold sm:gap-3">
          {count > 0 && <button onClick={onHistory} className="rounded-lg px-3 py-2 hover:bg-white/15">History</button>}
          <button onClick={onAccount} className="rounded-lg px-3 py-2 hover:bg-white/15">{user ? 'Account' : 'Log in'}</button>
        </nav>
      </header>

      <main>
        <section ref={track} className={film ? 'relative h-[480svh]' : 'relative'}>
          <div className={`room ${film ? 'sticky top-0 h-svh overflow-hidden' : 'pb-16'}`}>
            {film && <canvas ref={canvas} aria-hidden className="absolute inset-0 size-full" />}
            <div className={`relative z-10 mx-auto max-w-[1400px] px-4 sm:px-8 ${film ? 'pointer-events-none h-full' : ''}`}>
              <div className={film ? `absolute inset-x-4 top-[12svh] sm:inset-x-8 lg:top-1/2 lg:max-w-[46%] lg:-translate-y-1/2 ${step === 0 ? 'pointer-events-auto' : ''} ${scene(0).replace('translate-y-3', '')}` : 'max-w-3xl pt-28 pb-10'}>
                <h1 className="display text-[clamp(2.2rem,min(5.4vw,10svh),5.1rem)] leading-[0.98] font-bold text-balance">Your client said &ldquo;modern&rdquo;. What did they mean?</h1>
                <p className="mt-4 max-w-[34ch] text-lg leading-snug text-white/90 sm:mt-6 sm:text-xl">Paste their message. See what they really said, what is unclear and what is missing. Then send back the right questions.</p>
                <button onClick={onStart} className={`${button} mt-5 sm:mt-8`}>Make a brief</button>
                <p className="mt-3 text-white/80 max-sm:hidden sm:mt-4">Free. No login needed.</p>
              </div>
              {film && <>
                {[
                  ['', ''],
                  ['It picks out the client\u2019s exact words.', 'Code checks that every quote is really in the message.'],
                  ['Clear words are confirmed. Vague words are not.', '\u201cModern\u201d could mean anything, so it stays unclear.'],
                ].map(([big, small], n) => n > 0 && <div key={n} className={`absolute inset-x-4 bottom-[7svh] sm:inset-x-8 ${scene(n)}`}>
                  <p className="display max-w-[19ch] text-[clamp(1.9rem,3.8vw,3.5rem)] leading-none font-bold">{big}</p><p className="mt-3 text-lg text-white/90">{small}</p></div>)}
                <div className={`absolute inset-x-4 bottom-[5svh] sm:inset-x-8 sm:flex sm:items-end sm:justify-between ${step === 3 ? 'pointer-events-auto' : ''} ${scene(3)}`}>
                  <div><p className="display max-w-[19ch] text-[clamp(1.9rem,3.8vw,3.5rem)] leading-none font-bold">What nobody said becomes a question.</p><p className="mt-3 text-lg text-white/90 max-sm:hidden">AskFirst never fills the gaps with a guess.</p></div>
                  <button onClick={onStart} className={`${button} mt-4 shrink-0`}>Make a brief</button>
                </div>
                <p aria-hidden className={`absolute bottom-7 left-8 hidden font-semibold text-white/80 lg:block ${step ? 'opacity-0' : ''} transition-opacity`}>Scroll to watch it sort the message</p>
              </>}
            </div>
            <Still hidden={film} />
          </div>
        </section>

        <section className="bg-paper text-ink">
          <div className="mx-auto grid max-w-[1200px] gap-10 px-4 py-20 sm:px-8 sm:py-28 lg:grid-cols-[1fr_1.15fr] lg:items-center lg:gap-16">
            <div>
              <h2 className="display text-[clamp(2rem,4.2vw,3.6rem)] leading-none font-bold text-balance">You send this back.</h2>
              <p className="mt-5 max-w-[42ch] text-lg text-soft">These are four of the questions AskFirst wrote for the bakery. Change any of them, copy them, and paste them into WhatsApp or email. Nothing goes to your client until you send it.</p>
            </div>
            <div className="reply relative bg-lime p-6 sm:p-9">
              <p className="text-lg">Thanks! Before I quote a price, could you tell me:</p>
              <ol className="mt-4 grid list-decimal gap-3 pl-6 text-lg font-semibold sm:text-xl">{QUESTIONS.map(q => <li key={q} className="pl-1">{q}</li>)}</ol>
            </div>
          </div>
        </section>

        <section className="bg-white text-ink">
          <div className="mx-auto max-w-[1200px] px-4 py-20 sm:px-8 sm:py-28">
            <h2 className="display max-w-[18ch] text-[clamp(2rem,4.2vw,3.6rem)] leading-none font-bold">The AI reads. Code checks. You decide.</h2>
            <dl className="mt-12 grid gap-x-16 gap-y-10 lg:grid-cols-[1.3fr_1fr]">
              <div className="lg:row-span-2"><dt className="display text-2xl leading-tight font-bold sm:text-4xl">If a quote is not in the message, it is thrown out.</dt>
                <dd className="mt-3 max-w-[48ch] text-lg text-soft">The AI must show the client&rsquo;s words for every detail. Code then looks for those words in the message. An invented detail has no words to show, so it never reaches your brief.</dd></div>
              <div><dt className="text-xl font-bold">Vague words are never confirmed</dt><dd className="mt-2 text-lg text-soft">&ldquo;Modern&rdquo;, &ldquo;simple&rdquo; and &ldquo;ASAP&rdquo; are on a fixed list. The AI cannot overrule it.</dd></div>
              <div><dt className="text-xl font-bold">You keep the last word</dt><dd className="mt-2 text-lg text-soft">Edit any line. Your changes are marked as yours, not as the client&rsquo;s words.</dd></div>
            </dl>
            <p className="mt-14 max-w-[75ch] border-t border-line pt-6 text-soft">Tested on 37 made-up requests. On the 25 we improved it with, the latest run got 126 of 128 labels right. On 12 it had never seen, it got 54 of 59. It still makes mistakes, so read the brief before you use it. <a className="font-semibold text-pen underline" href="https://github.com/sridhar24nathan/askfirst#testing">See the test results</a></p>
          </div>
        </section>

        <section className="room">
          <div className="mx-auto max-w-[1200px] px-4 py-20 sm:px-8 sm:py-28">
            <h2 className="display max-w-[16ch] text-[clamp(2.2rem,5vw,4.4rem)] leading-none font-bold">Got a vague message right now?</h2>
            <button onClick={onStart} className={`${button} mt-8`}>Make a brief</button>
            <p className="mt-10 text-lg">Or try one of ours:</p>
            <div className="mt-3 flex flex-wrap gap-3">{SAMPLES.map(s => <button key={s.name} onClick={() => onSample(s.text)} className="rounded-xl bg-white/15 px-5 py-3 font-bold hover:bg-white hover:text-pen">{s.name}</button>)}</div>
          </div>
        </section>
      </main>
      <footer className="bg-deep">
        <div className="mx-auto flex max-w-[1200px] flex-wrap justify-between gap-x-8 gap-y-3 px-4 py-8 text-white/85 sm:px-8">
          <p>Made by team Synaptec for the MeetAndHack Hackathon.</p>
          <p>Messages are read by an AI provider (Groq). Remove private details first. <a className="underline" href="https://github.com/sridhar24nathan/askfirst">View the code</a></p>
        </div>
      </footer>
    </div>
  )
}

/** The same story without motion: shown when the 3D scene is off, and always there for screen readers. */
function Still({ hidden }: { hidden: boolean }) {
  return (
    <div className={hidden ? 'sr-only' : 'mx-auto grid max-w-[1400px] gap-8 px-4 sm:px-8 lg:grid-cols-[1fr_1.6fr] lg:items-center'}>
      <p className="message max-w-md bg-white p-6 text-xl leading-relaxed font-semibold text-ink">{LINES.map((line, i) => <span key={i}>{line.map(x => x.kind ? <mark key={x.text} className={x.kind}>{x.text}</mark> : x.text)} </span>)}</p>
      <div className="grid gap-6 sm:grid-cols-3">{(Object.keys(GROUPS) as Kind[]).map(k => <div key={k}>
        <h2 className="display text-2xl font-bold">{GROUPS[k].title}</h2>
        <ul className="mt-3 grid justify-items-start gap-2">{GROUPS[k].items.map(t => <li key={t} className={`rounded-lg px-3 py-1.5 font-semibold ${LOOK[k]}`}>{t}</li>)}</ul>
      </div>)}</div>
    </div>
  )
}
