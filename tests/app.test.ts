import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { AiUnavailable, type AI } from '../server/ai.ts'
import { createApp } from '../server/app.ts'

const ai: AI = {
  extract: async () => ({ projectType: 'design', items: [{ field: 'purpose', label: 'Logo', quote: 'a logo', value: 'Logo', clear: true, whyUnclear: '' }] }),
  check: async c => ({ results: c.map(x => ({ id: x.id, verdict: 'says_this', reason: '' })) }),
  ask: async () => ({ questions: [] }),
}
const post = (app: ReturnType<typeof createApp>, body: unknown) => request(app).post('/api/brief').send(body as object)

describe('API', () => {
  it('makes a brief', async () => {
    const r = await post(createApp(ai), { message: ' I need a logo ' })
    expect(r.status).toBe(200)
    expect(r.body.items[0].status).toBe('confirmed')
  })
  it('explains bad input in plain words', async () => {
    const app = createApp(ai, { perMinute: 99 })
    for (const body of [{}, { message: '' }, { message: '  \n ' }, { message: '!!!' }, { message: 5 }, { message: 'a'.repeat(4001) }]) {
      const r = await post(app, body)
      expect(r.status).toBe(400)
      expect(r.body.error).toMatch(/\.$/)
    }
    expect((await request(app).post('/api/brief').set('Content-Type', 'application/json').send('{bad')).status).toBe(400)
    expect((await post(app, { message: 'a'.repeat(50_000) })).status).toBe(413)
  })
  it('says so when the AI is busy', async () => {
    const r = await post(createApp({ ...ai, extract: async () => { throw new AiUnavailable('429') } }), { message: 'I need a logo' })
    expect(r.status).toBe(503)
    expect(r.body.error).toContain('no brief was made')
  })
  it('hides internal errors', async () => {
    const r = await post(createApp({ ...ai, extract: async () => { throw new Error('secret detail') } }), { message: 'I need a logo' })
    expect(r.status).toBe(500)
    expect(JSON.stringify(r.body)).not.toContain('secret')
  })
  it('stops at the daily limit for everyone', async () => {
    const app = createApp(ai, { perDay: 1 })
    await post(app, { message: 'logo' })
    const r = await post(app, { message: 'logo' })
    expect(r.status).toBe(429)
    expect(r.body.error).toContain('today')
  })
  it('stops one visitor before they use up the limit for everyone', async () => {
    process.env.RENDER = 'true'
    try {
      const app = createApp(ai, { perVisitor: 1 })
      const from = (ip: string) => request(app).post('/api/brief').set('CF-Connecting-IP', ip).send({ message: 'logo' })
      await from('1.1.1.1')
      const r = await from('1.1.1.1')
      expect(r.status).toBe(429)
      expect(r.body.error).toContain('your limit')
      expect((await from('2.2.2.2')).status).toBe(200)
    } finally { delete process.env.RENDER }
  })
  it('does not count empty messages towards the limit', async () => {
    const app = createApp(ai, { perMinute: 1 })
    for (let i = 0; i < 3; i++) await post(app, { message: '' })
    expect((await post(app, { message: 'logo' })).status).toBe(200)
  })
  it('counts each visitor apart on Render', async () => {
    process.env.RENDER = 'true'
    try {
      const app = createApp(ai, { perMinute: 1 })
      const from = (ip: string) => request(app).post('/api/brief').set('CF-Connecting-IP', ip).send({ message: 'logo' })
      expect((await from('1.1.1.1')).status).toBe(200)
      expect((await from('2.2.2.2')).status).toBe(200)
      expect((await from('1.1.1.1')).status).toBe(429)
    } finally { delete process.env.RENDER }
  })
  it('limits repeated use', async () => {
    const app = createApp(ai, { perMinute: 2 })
    await post(app, { message: 'logo' }); await post(app, { message: 'logo' })
    expect((await post(app, { message: 'logo' })).status).toBe(429)
  })
})
