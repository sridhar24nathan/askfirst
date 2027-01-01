// Sign up, reset a password with the recovery code, get a new code, delete the account.
// Logging in goes straight to Supabase Auth. Runs with verify_jwt off: signing up and resetting
// happen before a person is logged in, and the other two actions check the login below.
import { createClient } from 'npm:@supabase/supabase-js@2'

const secret = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default
const db = createClient(Deno.env.get('SUPABASE_URL')!, secret, { auth: { persistSession: false, autoRefreshToken: false } })

const ORIGINS = ['https://askfirst-irxm.onrender.com', 'http://localhost:8787', 'http://localhost:5173']
const LETTERS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ' // 32 entries; O, I and L are read as 0 and 1
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('')
const hash = async (text: string) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
const clean = (code: string) => code.toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/[^A-Z0-9]/g, '')
const newCode = () => [...crypto.getRandomValues(new Uint8Array(24))].map(b => LETTERS[b % 32]).join('').replace(/(.{4})(?=.)/g, '$1-')

class Refused extends Error { constructor(public status: number, message: string) { super(message) } }

function must(error: unknown) { if (error) throw error }

async function saveCode(user_id: string, username: string) {
  const code = newCode()
  must((await db.from('recovery').upsert({ user_id, username, code_hash: await hash(clean(code)) })).error)
  return code
}

async function person(req: Request) {
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer /i, '')
  const { data } = await db.auth.getUser(token)
  if (!data?.user) throw new Refused(401, 'Please log in again.')
  return data.user
}

async function run(req: Request) {
  const body = await req.json().catch(() => ({}))
  const text = (v: unknown) => (typeof v === 'string' ? v : '')
  const username = text(body.username).trim().toLowerCase(), password = text(body.password)

  if (body.action === 'signup' || body.action === 'reset') {
    if (!/^[a-z0-9_]{3,20}$/.test(username)) throw new Refused(400, 'A username needs 3 to 20 letters, numbers or _.')
    if (password.length < 8 || new TextEncoder().encode(password).length > 72) throw new Refused(400, 'A password needs 8 to 72 characters.')
    const ip = req.headers.get('cf-connecting-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown'
    const tries = await db.rpc('may_try', { caller: (await hash(secret + ip)).slice(0, 24) })
    must(tries.error)
    if (!tries.data) throw new Refused(429, 'Too many tries. Please wait an hour and try again.')
  }

  if (body.action === 'signup') {
    const made = await db.auth.admin.createUser({
      email: `${username}@users.askfirst.invalid`, // never used for mail: accounts have no email address
      password, email_confirm: true, user_metadata: { username },
    })
    if (made.error?.code === 'email_exists') throw new Refused(409, 'This username is taken. Please choose another.')
    if (made.error?.code === 'weak_password') throw new Refused(400, 'This password is too easy to guess. Please choose another.')
    must(made.error)
    try { return { code: await saveCode(made.data.user!.id, username) } }
    catch (e) { await db.auth.admin.deleteUser(made.data.user!.id); throw e }
  }

  if (body.action === 'reset') {
    const found = await db.from('recovery').select('user_id, code_hash').eq('username', username).maybeSingle()
    must(found.error)
    if (!found.data || found.data.code_hash !== await hash(clean(text(body.code)))) throw new Refused(400, 'This username and recovery code do not match.')
    const changed = await db.auth.admin.updateUserById(found.data.user_id, { password })
    if (changed.error?.code === 'weak_password') throw new Refused(400, 'This password is too easy to guess. Please choose another.')
    must(changed.error)
    must((await db.rpc('end_sessions', { person: found.data.user_id })).error)
    return { code: await saveCode(found.data.user_id, username) }
  }

  if (body.action === 'newcode') {
    const user = await person(req)
    return { code: await saveCode(user.id, user.email!.split('@')[0]!) }
  }

  if (body.action === 'delete') {
    must((await db.auth.admin.deleteUser((await person(req)).id)).error)
    return { ok: true }
  }
  throw new Refused(400, 'We could not read that request.')
}

Deno.serve(async req => {
  const origin = req.headers.get('origin') ?? ''
  const headers = {
    'Content-Type': 'application/json', Vary: 'Origin',
    'Access-Control-Allow-Origin': ORIGINS.includes(origin) ? origin : ORIGINS[0]!,
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  }
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  try { return new Response(JSON.stringify(await run(req)), { headers }) }
  catch (e) {
    if (e instanceof Refused) return new Response(JSON.stringify({ error: e.message }), { status: e.status, headers })
    console.error('[account]', (e as { code?: string })?.code ?? (e as Error)?.name) // never names, passwords or codes
    return new Response(JSON.stringify({ error: 'Accounts are not working right now. You can still use AskFirst without one.' }), { status: 500, headers })
  }
})
