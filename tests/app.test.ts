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
  it('limits repeated use', async () => {
    const app = createApp(ai, { perMinute: 2 })
    await post(app, { message: 'logo' }); await post(app, { message: 'logo' })
    expect((await post(app, { message: 'logo' })).status).toBe(429)
  })
})
