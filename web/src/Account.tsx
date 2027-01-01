import { useState, type FormEvent } from 'react'
import { deleteAccount, logIn, newRecoveryCode, resetPassword, signUp, type User } from './account.ts'
import { CopyButton } from './CopyButton.tsx'

const field = 'mt-1 w-full rounded-2xl border-2 border-line bg-white px-4 py-3 text-lg font-normal'
const main = 'rounded-full bg-pen px-6 py-3 font-bold text-white hover:bg-[#0f37ab] disabled:opacity-60'
const plain = 'rounded-full border-2 border-pen bg-white px-5 py-2.5 font-bold text-pen hover:bg-[#eef3ff] disabled:opacity-60'
const card = 'rounded-[28px] bg-white p-5 text-ink sm:p-7'

interface Props {
  user: User | null; ready: boolean; onDevice: number; inAccount: number
  watch: () => Promise<void>; moveIn: () => Promise<boolean>; leave: () => Promise<void>; onDone: () => void
}
type Mode = 'login' | 'signup' | 'reset'

export function Account({ user, ready, onDevice, inAccount, watch, moveIn, leave, onDone }: Props) {
  const [mode, setMode] = useState<Mode>('login')
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [fresh, setFresh] = useState('') // a new recovery code, shown once

  async function run(job: () => Promise<unknown>) {
    if (busy) return
    setBusy(true); setError('')
    try { await job() } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  const change = (m: Mode) => { setMode(m); setError(''); setPassword(''); setCode('') }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    void run(async () => {
      const username = name.trim().toLowerCase()
      if (mode !== 'login') {
        if (!/^[a-z0-9_]{3,20}$/.test(username)) throw new Error('A username needs 3 to 20 letters, numbers or _.')
        if (password.length < 8) throw new Error('A password needs at least 8 characters.')
        setFresh(mode === 'signup' ? await signUp(username, password) : await resetPassword(username, password, code))
      }
      await watch()
      await logIn(username, password).catch(e => { setMode('login'); throw e })
      setPassword(''); setCode('')
      if (mode === 'login') onDone()
    })
  }
  const problem = error && <p role="alert" className="mt-4 rounded-lg border border-[#d6336c] bg-[#fff0f5] p-3 font-semibold text-pink">{error}</p>

  if (fresh) return (
    <section className="mx-auto max-w-xl pb-16">
      <h1 className="display pearl text-[clamp(2.4rem,6vw,4rem)] leading-none font-bold break-words">Save your recovery code</h1>
      <p className="mt-2 text-lg">If you forget your password, this code is the <b>only</b> way back into your account. We show it once and cannot send it to you later.</p>
      <p className="mt-4 rounded-[28px] bg-white p-6 text-center text-ink font-mono text-xl font-bold break-words select-all">{fresh}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <CopyButton label="Copy code" text={`AskFirst recovery code: ${fresh}`} />
        <button className={main} disabled={busy} onClick={() => { setFresh(''); if (user) onDone() }}>I have saved it</button>
      </div>
      {problem}
    </section>
  )

  if (user) return (
    <section className="mx-auto grid max-w-xl gap-4 pb-16">
      <div><h1 className="display pearl text-[clamp(2.4rem,6vw,4rem)] leading-none font-bold break-words">{user.name}</h1>
        <p className="mt-3 text-white/90">You are logged in. Your briefs, with the client&rsquo;s messages in them, are saved in your account, so you can open them on any device. Other users cannot see them. The person who runs AskFirst can reach the database, so leave out private details.</p></div>
      {onDevice > 0 && ready && <div className={card}>
        <h2 className="text-lg font-bold text-pen">{onDevice} {onDevice === 1 ? 'brief is' : 'briefs are'} only on this device</h2>
        <p className="mt-1 text-soft">You made {onDevice === 1 ? 'it' : 'them'} without logging in. Moving puts {onDevice === 1 ? 'it' : 'them'} in your account.{onDevice + inAccount > 100 && ' An account keeps the newest 100 briefs, so the oldest ones will be removed.'}</p>
        <button disabled={busy} onClick={() => void run(async () => { if (!(await moveIn())) throw new Error('They could not be moved. They are still on this device. Please try again.') })} className={`${main} mt-3`}>{busy ? 'Please wait\u2026' : 'Move to my account'}</button>
      </div>}
      <div className={`${card} flex flex-wrap gap-2`}>
        <button className={main} disabled={busy} onClick={() => void run(leave)}>Log out</button>
        <button className={plain} disabled={busy} onClick={() => { if (confirm('Make a new recovery code? The old one will stop working.')) void run(async () => setFresh(await newRecoveryCode())) }}>Get a new recovery code</button>
      </div>
      <div className={card}>
        <h2 className="text-lg font-bold">Delete account</h2>
        <p className="mt-1 text-soft">Removes your account and every brief in it for good.</p>
        <button disabled={busy} className="mt-3 rounded-full border-2 border-[#d6336c] bg-white px-5 py-2.5 font-bold text-pink hover:bg-[#fff0f5] disabled:opacity-60"
          onClick={() => { if (confirm(`Delete the account \u201c${user.name}\u201d and all its briefs? This cannot be undone.`)) void run(deleteAccount) }}>Delete my account</button>
      </div>
      {problem}
    </section>
  )

  return (
    <section className="mx-auto max-w-xl pb-16">
      <h1 className="display pearl text-[clamp(2.4rem,6vw,4rem)] leading-none font-bold break-words">{{ login: 'Log in', signup: 'Create an account', reset: 'Choose a new password' }[mode]}</h1>
      <p className="mt-3 text-lg text-white/90">An account is optional. It keeps your history the same on your phone and computer. AskFirst works fully without one.</p>
      <form onSubmit={submit} className={`${card} bubble3d mt-6 grid gap-4`}>
        <label className="font-semibold">Username
          <input className={field} value={name} onChange={e => { setName(e.target.value); setError('') }} required autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={20} />
          {mode === 'signup' && <span className="text-sm font-normal text-soft">3 to 20 letters, numbers or _. We do not ask for your email.</span>}
        </label>
        {mode === 'reset' && <label className="font-semibold">Recovery code
          <input className={`${field} font-mono`} value={code} onChange={e => { setCode(e.target.value); setError('') }} required autoComplete="off" autoCapitalize="characters" spellCheck={false} />
          <span className="text-sm font-normal text-soft">You saved this when you created the account.</span>
        </label>}
        <div>
          <label htmlFor="password" className="font-semibold">{mode === 'reset' ? 'New password' : 'Password'}</label>
          <input id="password" className={field} type={show ? 'text' : 'password'} value={password} onChange={e => { setPassword(e.target.value); setError('') }} required maxLength={72} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
          <label className="mt-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={show} onChange={e => setShow(e.target.checked)} className="size-4" />Show password{mode !== 'login' && ' (at least 8 characters)'}</label>
        </div>
        <button disabled={busy} className={`${main} text-lg`}>{busy ? 'Please wait\u2026' : { login: 'Log in', signup: 'Create account', reset: 'Save new password' }[mode]}</button>
      </form>
      {problem}
      <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 font-bold text-white">
        {mode !== 'signup' && <button className="underline" onClick={() => change('signup')}>Create an account</button>}
        {mode !== 'login' && <button className="underline" onClick={() => change('login')}>I have an account</button>}
        {mode !== 'reset' && <button className="underline" onClick={() => change('reset')}>Forgot password</button>}
      </div>
    </section>
  )
}
