import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'
import express, { type NextFunction, type Request, type Response } from 'express'
import { ipKeyGenerator, rateLimit } from 'express-rate-limit'

import { FIELDS, MAX_MESSAGE, PROJECT_TYPES } from '../shared/types.ts'
import { AiUnavailable, type AI } from './ai.ts'
import { briefPdf } from './pdf.ts'
import { makeBrief, readReply } from './pipeline.ts'

/** Render puts Cloudflare in front, so req.ip is a shared proxy there. Cloudflare gives the visitor's own address. */
const visitor = (req: Request) =>
  ipKeyGenerator((process.env.RENDER && req.get('cf-connecting-ip')) || req.ip || 'unknown')

/** Empty or too long messages never reach the AI, so they do not count towards a limit. */
const onlyRealTries = { skipFailedRequests: true, requestWasSuccessful: (_req: Request, res: Response) => res.statusCode !== 400 && res.statusCode !== 413 }

const ReplyInput = z.object({
  projectType: z.enum(PROJECT_TYPES),
  open: z.array(z.object({ id: z.string().max(40), field: z.enum(FIELDS), topic: z.string().max(100), question: z.string().max(400), number: z.number().nullable(), clientWords: z.string().max(4000) })).max(60),
})

const PdfRequest = z.object({
  title: z.string().trim().min(1).max(200),
  items: z.array(z.object({
    id: z.string().max(40), field: z.enum(FIELDS), label: z.string().max(200), value: z.string().max(4000), status: z.enum(['confirmed', 'unclear', 'missing']),
    quote: z.string().max(4000), start: z.number().nullable(), end: z.number().nullable(), reason: z.string().max(4000), edited: z.boolean().optional(), from: z.number().optional(),
  })).max(150),
  questions: z.array(z.object({ id: z.string().max(40), itemId: z.string().max(40), text: z.string().max(1000) })).max(100),
})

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
  /** Returns the pasted text, or answers with what is wrong and returns an empty string. */
  const pasted = (req: Request, res: Response, what: string) => {
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : ''
    if (!/[\p{L}\p{N}]/u.test(message)) {
      res.status(400).json({ error: `Please paste the client\u2019s ${what} first.` }); return ''
    }
    if (message.length > MAX_MESSAGE) {
      res.status(400).json({ error: `This message is too long. Please keep it under ${MAX_MESSAGE} characters.` }); return ''
    }
    return message
  }
  app.post('/api/brief', limit, visitorDay, daily, express.json({ limit: '40kb' }), async (req, res) => {
    const message = pasted(req, res, 'message')
    if (message) res.json(await makeBrief(ai, message))
  })
  app.post('/api/reply', limit, visitorDay, daily, express.json({ limit: '150kb' }), async (req, res) => {
    const message = pasted(req, res, 'reply')
    if (!message) return
    const more = ReplyInput.safeParse(req.body)
    if (!more.success) { res.status(400).json({ error: 'We could not read that request.' }); return }
    res.json(await readReply(ai, message, more.data.open, more.data.projectType))
  })
  const pdfLimit = rateLimit({
    windowMs: 60_000, limit: 20, keyGenerator: visitor, standardHeaders: false, legacyHeaders: false,
    message: { error: 'You have downloaded many PDFs in the last minute. Please wait a minute and try again.' },
  })
  app.post('/api/pdf', pdfLimit, express.json({ limit: '300kb' }), async (req, res) => {
    const brief = PdfRequest.safeParse(req.body)
    if (!brief.success) { res.status(400).json({ error: 'We could not read that request.' }); return }
    res.type('application/pdf').send(await briefPdf(brief.data))
  })
  app.use('/api', (_req, res) => { res.status(404).json({ error: 'Not found.' }) })

  // One command can run the whole product: the built page is served from here too.
  if (existsSync(dist)) app.use(express.static(dist))

  app.use((err: Error & { status?: number }, req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AiUnavailable) {
      res.status(503).json({ error: `The AI is busy or not reachable right now, so ${req.path === '/api/reply' ? 'the brief was not changed' : 'no brief was made'}. Your text is still here. Please try again in a minute.` })
    } else if (err.status && err.status < 500) {
      res.status(err.status).json({ error: err.status === 413 ? 'This message is too long.' : 'We could not read that request.' })
    } else {
      console.error('[error]', err.name) // never the client's text
      res.status(500).json({ error: 'Something went wrong on our side. Your text is still here. Please try again.' })
    }
  })
  return app
}
