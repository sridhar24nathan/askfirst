import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import express, { type NextFunction, type Request, type Response } from 'express'
import { ipKeyGenerator, rateLimit } from 'express-rate-limit'
import { MAX_MESSAGE } from '../shared/types.ts'
import { AiUnavailable, type AI } from './ai.ts'
import { makeBrief } from './pipeline.ts'

/** Render puts Cloudflare in front, so req.ip is a shared proxy there. Cloudflare gives the visitor's own address. */
const visitor = (req: Request) =>
  ipKeyGenerator((process.env.RENDER && req.get('cf-connecting-ip')) || req.ip || 'unknown')

/** Empty or too long messages never reach the AI, so they do not count towards a limit. */
const onlyRealTries = { skipFailedRequests: true, requestWasSuccessful: (_req: Request, res: Response) => res.statusCode !== 400 && res.statusCode !== 413 }

const dist = fileURLToPath(new URL('../dist', import.meta.url))

export function createApp(ai: AI, { perMinute = 10, perVisitor = 60, perDay = Number(process.env.DAILY_LIMIT) || 300 } = {}) {
  const app = express()
  app.disable('x-powered-by')
  app.set('trust proxy', 1)
  app.use((req, res, next) => {
    res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY' })
    const allowed = process.env.ALLOWED_ORIGIN
    if (allowed && req.headers.origin === allowed) {
      res.set({ 'Access-Control-Allow-Origin': allowed, 'Access-Control-Allow-Headers': 'Content-Type', Vary: 'Origin' })
    }
    if (req.method === 'OPTIONS') { res.sendStatus(204); return }
    next()
  })
  app.get('/api/health', (_req, res) => { res.json({ ok: true, aiReady: !!process.env.GROQ_API_KEY }) })

  const limit = rateLimit({
    windowMs: 60_000, limit: perMinute, keyGenerator: visitor, ...onlyRealTries, standardHeaders: 'draft-8', legacyHeaders: false,
    message: { error: 'You have made several briefs in the last minute. Please wait a minute and try again. Your text is still here.' },
  })
  // One visitor cannot use up the whole day's limit for everyone else.
  const visitorDay = rateLimit({
    windowMs: 24 * 60 * 60_000, limit: perVisitor, standardHeaders: false, legacyHeaders: false, keyGenerator: visitor, ...onlyRealTries,
    message: { error: 'You have reached your limit of briefs for today. Your text is still here. Please try again tomorrow.' },
  })
  // One shared count for all visitors, so a public link cannot run up the AI bill.
  const daily = rateLimit({
    windowMs: 24 * 60 * 60_000, limit: perDay, standardHeaders: false, legacyHeaders: false, keyGenerator: () => 'everyone', ...onlyRealTries,
    message: { error: 'AskFirst has reached its limit for today. Your text is still here. Please try again tomorrow.' },
  })
  app.post('/api/brief', limit, visitorDay, daily, express.json({ limit: '40kb' }), async (req, res) => {
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : ''
    if (!/[\p{L}\p{N}]/u.test(message)) {
      res.status(400).json({ error: 'Please paste the client\u2019s message first.' }); return
    }
    if (message.length > MAX_MESSAGE) {
      res.status(400).json({ error: `This message is too long. Please keep it under ${MAX_MESSAGE} characters.` }); return
    }
    res.json(await makeBrief(ai, message))
  })
  app.use('/api', (_req, res) => { res.status(404).json({ error: 'Not found.' }) })

  // One command can run the whole product: the built page is served from here too.
  if (existsSync(dist)) app.use(express.static(dist))

  app.use((err: Error & { status?: number }, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AiUnavailable) {
      res.status(503).json({ error: 'The AI is busy or not reachable right now, so no brief was made. Your text is still here. Please try again in a minute.' })
    } else if (err.status && err.status < 500) {
      res.status(err.status).json({ error: err.status === 413 ? 'This message is too long.' : 'We could not read that request.' })
    } else {
      console.error('[error]', err.name) // never the client's text
      res.status(500).json({ error: 'Something went wrong on our side. Your text is still here. Please try again.' })
    }
  })
  return app
}
