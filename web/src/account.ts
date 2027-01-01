import type { SupabaseClient } from '@supabase/supabase-js'
import { isDraft, type Draft } from './drafts.ts'
import type { Store } from './cloud.ts'
import { SUPABASE_KEY, SUPABASE_URL } from './supabase.ts'

export interface User { id: string; name: string }

const DOWN = 'Accounts are not reachable right now. You can still use AskFirst without one.'
const email = (name: string) => `${name.trim().toLowerCase()}@users.askfirst.invalid`

let made: Promise<SupabaseClient> | undefined
/** Loaded only when someone uses an account, so the page stays light for everyone else. */
const client = () => made ??= import('@supabase/supabase-js').then(m => m.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { storageKey: 'askfirst-login', detectSessionInUrl: false } }))
  .catch(e => { made = undefined; throw e })

export function mayBeLoggedIn() { try { return !!localStorage.getItem('askfirst-login') } catch { return false } }

/** Tells the page who is logged in, now and after every change, also from another tab. */
export async function watchUser(tell: (user: User | null) => void): Promise<() => void> {
  const { data } = (await client()).auth.onAuthStateChange((_event, session) => {
    const u = session?.user
    tell(u ? { id: u.id, name: String(u.user_metadata.username ?? 'account') } : null)
  })
  return () => data.subscription.unsubscribe()
}

async function call(action: string, body: object = {}): Promise<string> {
  const db = await client().catch(() => { throw new Error(DOWN) })
  const { data: { session } } = await db.auth.getSession()
  const res = await fetch(`${SUPABASE_URL}/functions/v1/account`, {
    method: 'POST', signal: AbortSignal.timeout(20_000),
    headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY, ...(session && { Authorization: `Bearer ${session.access_token}` }) },
    body: JSON.stringify({ action, ...body }),
  }).catch(() => { throw new Error(DOWN) })
  const answer = await res.json().catch(() => null)
  if (!res.ok || !answer) throw new Error(answer?.error ?? DOWN)
  return answer.code ?? ''
}

export async function logIn(username: string, password: string) {
  const db = await client().catch(() => { throw new Error(DOWN) })
  const { error } = await db.auth.signInWithPassword({ email: email(username), password })
  if (!error) return
  if (error.code === 'invalid_credentials' || error.code === 'validation_failed') throw new Error('This username and password do not match.')
  throw new Error(error.status === 429 ? 'Too many tries. Please wait a few minutes and try again.' : DOWN)
}
/** These two return the recovery code, which is shown once. */
export const signUp = (username: string, password: string) => call('signup', { username, password })
export const resetPassword = (username: string, password: string, code: string) => call('reset', { username, password, code })
export const newRecoveryCode = () => call('newcode')
export const logOut = async () => { await (await client()).auth.signOut({ scope: 'local' }) }
export const deleteAccount = async () => { await call('delete'); await logOut() }

export const accountStore: Store = {
  async load() {
    const { data, error } = await (await client()).from('briefs').select('id, title, made_at, brief').order('made_at', { ascending: false })
    if (error) throw error
    return data.map(r => ({ id: r.id, title: r.title, at: r.made_at, brief: r.brief }) as Draft).filter(isDraft)
  },
  async save(list) {
    const { error } = await (await client()).from('briefs').upsert(list.map(d => ({ id: d.id, title: d.title, made_at: d.at, brief: d.brief })))
    if (error) throw error
  },
  async remove(ids) {
    const { error } = await (await client()).from('briefs').delete().in('id', ids)
    if (error) throw error
  },
}
