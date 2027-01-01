// Checks the real account service with two throwaway accounts, then deletes them.
// Run: npm run test:accounts
import { randomBytes } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { SUPABASE_KEY, SUPABASE_URL } from '../web/src/supabase.ts'

const client = () => createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
const secret = () => randomBytes(12).toString('hex')
const email = (name: string) => `${name}@users.askfirst.invalid`
let bad = 0
const check = (name: string, ok: boolean, more: unknown = '') => { if (!ok) bad++; console.log(ok ? 'ok   ' : 'FAIL ', name, ok ? '' : more) }

async function call(body: object, token = '') {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/account`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY, ...(token && { Authorization: `Bearer ${token}` }) }, body: JSON.stringify(body),
  })
  return { status: res.status, body: await res.json() as { code?: string; error?: string } }
}
const people = await Promise.all(['a', 'b'].map(async x => {
  const username = `test_${x}_${randomBytes(4).toString('hex')}`, password = secret(), db = client()
  const made = await call({ action: 'signup', username, password })
  const login = await db.auth.signInWithPassword({ email: email(username), password })
  check(`${x}: sign up and log in`, made.status === 200 && !!login.data.session, [made.status, made.body.error, login.error?.message])
  return { username, password, code: made.body.code ?? '', db, id: login.data.user?.id ?? '', token: login.data.session?.access_token ?? '' }
}))
const [a, b] = people as [typeof people[0], typeof people[0]]
const row = (id: string, at = 1) => ({ id, title: 'T', made_at: at, brief: { message: 'secret of a' } })

try {
  check('a saves a brief', !(await a.db.from('briefs').upsert(row('one'))).error)
  check('a reads it back', (await a.db.from('briefs').select()).data?.length === 1)
  check('b cannot read it', (await b.db.from('briefs').select()).data?.length === 0)
  check('b cannot change it', (await b.db.from('briefs').update({ title: 'x' }).eq('user_id', a.id).select()).data?.length === 0)
  check('b cannot delete it', (await b.db.from('briefs').delete().eq('user_id', a.id).select()).data?.length === 0)
  check('b cannot write as a', !!(await b.db.from('briefs').insert({ ...row('two'), user_id: a.id })).error)
  check('a guest cannot read briefs', !(await client().from('briefs').select()).data?.length)
  for (const t of ['recovery', 'account_tries']) check(`nobody can read ${t}`, !!(await a.db.from(t).select()).error && !!(await client().from(t).select()).error)
  check('nobody can end another session', !!(await b.db.rpc('end_sessions', { person: a.id })).error)
  check('a brief that is too large is refused', !!(await a.db.from('briefs').insert({ ...row('big'), brief: { message: 'x'.repeat(200001) } })).error)
  await a.db.from('briefs').upsert(Array.from({ length: 104 }, (_, i) => row(`n${i}`, i + 10)))
  const kept = (await a.db.from('briefs').select('id, made_at').order('made_at')).data
  check('only the newest 100 are kept', kept?.length === 100 && kept[0]?.made_at === 14, [kept?.length, kept?.[0]])

  check('a used name is refused', (await call({ action: 'signup', username: a.username.toUpperCase(), password: secret() })).status === 409)
  check('a short password is refused', (await call({ action: 'signup', username: 'test_short', password: '1234567' })).status === 400)
  check('a wrong recovery code is refused', (await call({ action: 'reset', username: a.username, password: secret(), code: b.code })).status === 400)
  check('a wrong password is refused', !!(await client().auth.signInWithPassword({ email: email(a.username), password: secret() })).error)
  check('deleting needs a login', (await call({ action: 'delete' })).status === 401 && (await call({ action: 'delete' }, SUPABASE_KEY)).status === 401)

  const next = secret()
  const reset = await call({ action: 'reset', username: a.username, password: next, code: a.code.toLowerCase().replaceAll('-', ' ') })
  check('reset works with the code', reset.status === 200 && reset.body.code !== a.code, reset)
  check('the old code stops working', (await call({ action: 'reset', username: a.username, password: secret(), code: a.code })).status === 400)
  check('the old password stops working', !!(await client().auth.signInWithPassword({ email: email(a.username), password: a.password })).error)
  check('other devices are logged out', !!(await a.db.auth.refreshSession()).error)
  const again = client()
  const login = await again.auth.signInWithPassword({ email: email(a.username), password: next })
  check('the new password works and briefs are still there', (await again.from('briefs').select('id')).data?.length === 100)
  a.token = login.data.session?.access_token ?? a.token
} finally {
  for (const p of people) check(`${p.username} deleted`, (await call({ action: 'delete' }, p.token)).status === 200)
}
check('a deleted account cannot log in', !!(await client().auth.signInWithPassword({ email: email(b.username), password: b.password })).error)
console.log(bad ? `\n${bad} failed` : '\nAll passed')
process.exitCode = bad ? 1 : 0
