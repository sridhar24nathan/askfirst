import { useEffect, useRef, useState } from 'react'
import { accountStore, logOut, mayBeLoggedIn, watchUser, type User } from './account.ts'
import { Cloud } from './cloud.ts'
import { loadDrafts, MAX_DRAFTS, saveDrafts, type Draft } from './drafts.ts'

/** Briefs come from the account when someone is logged in, and from this browser when not. The two are never mixed without asking. */
export function useDrafts() {
  const [device, setDevice] = useState<Draft[]>(loadDrafts)
  const [user, setUser] = useState<User | null>(null)
  const [checking, setChecking] = useState(mayBeLoggedIn)
  const [, redraw] = useState(0)
  const [full, setFull] = useState(false)
  const cloud = useRef<Cloud | null>(null)
  const watching = useRef(false)

  /** Starts listening for logins. Called at once for returning users, and before the first login for others. */
  async function watch() {
    if (watching.current) return
    watching.current = true
    try {
      let current = ''
      await watchUser(u => {
        setChecking(false)
        if ((u?.id ?? '') === current) return
        current = u?.id ?? ''
        cloud.current?.close()
        cloud.current = u ? new Cloud(accountStore, () => redraw(n => n + 1)) : null
        setUser(u)
        // Supabase asks that no other call is made inside this listener.
        if (u) setTimeout(() => void cloud.current?.load())
      })
    } catch { watching.current = false; setChecking(false) }
  }
  useEffect(() => { if (mayBeLoggedIn()) void watch() }, [])
  useEffect(() => { setFull(!saveDrafts(device)) }, [device])
  useEffect(() => {
    // Coming back to the page shows what was changed on another device.
    const back = () => { if (document.visibilityState === 'visible' && cloud.current) void cloud.current.flush().then(ok => { if (ok) void cloud.current?.load() }) }
    const leave = (e: BeforeUnloadEvent) => { if (cloud.current?.dirty) { void cloud.current.flush(); e.preventDefault() } }
    document.addEventListener('visibilitychange', back)
    window.addEventListener('beforeunload', leave)
    return () => { document.removeEventListener('visibilitychange', back); window.removeEventListener('beforeunload', leave) }
  }, [])

  const c = user ? cloud.current : null
  return {
    user, checking, watch, device,
    drafts: c ? c.list : device,
    loading: checking || (!!c && !c.loaded && !c.problem),
    problem: c ? c.problem : full ? 'device' as const : '' as const,
    setDrafts: (next: (list: Draft[]) => Draft[]) => { if (cloud.current) cloud.current.set(next); else setDevice(list => next(list).slice(0, MAX_DRAFTS)) },
    retry: () => { const now = cloud.current; if (now) void (now.problem === 'load' ? now.load() : now.flush()) },
    /** Moves this browser's briefs into the account. They leave the browser only after the account has them. */
    async moveIn() {
      const now = cloud.current
      if (!now?.loaded) return false
      const moving = device
      now.set(list => [...moving.filter(d => !list.some(x => x.id === d.id)), ...list].sort((a, b) => b.at - a.at))
      const ok = await now.flush()
      if (ok) setDevice(list => list.filter(d => !moving.includes(d)))
      return ok
    },
    async leave() {
      if (cloud.current && !(await cloud.current.flush()) && !confirm('Your last changes are not saved yet. Log out and lose them?')) return
      await logOut()
    },
  }
}
