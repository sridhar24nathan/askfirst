import { afterEach, describe, expect, it, vi } from 'vitest'
import { askForBrief } from '../web/src/request.ts'

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })
const calls = (...answers: (Response | Error)[]) => {
  const f = vi.fn(async () => { const a = answers.shift()!; if (a instanceof Error) throw a; return a })
  vi.stubGlobal('fetch', f)
  return f
}
const ask = () => askForBrief('/api/brief', 'logo', [0, 0])
afterEach(() => vi.unstubAllGlobals())

describe('askForBrief', () => {
  it('tries again after a dropped connection and a restarting server', async () => {
    const f = calls(new TypeError('network'), new Response('<html>', { status: 502 }), json(200, { items: [] }))
    expect(await ask()).toEqual({ brief: { items: [] } })
    expect(f).toHaveBeenCalledTimes(3)
  })
  it('gives up after three tries with a clear message', async () => {
    const f = calls(new TypeError('a'), new TypeError('b'), new TypeError('c'))
    expect(await ask()).toMatchObject({ error: expect.stringContaining('Check your internet') })
    expect(f).toHaveBeenCalledTimes(3)
  })
  it('shows a limit or a bad message at once, without trying again', async () => {
    for (const status of [400, 413, 429]) {
      const f = calls(json(status, { error: 'Plain words.' }))
      expect(await ask()).toEqual({ error: 'Plain words.' })
      expect(f).toHaveBeenCalledTimes(1)
    }
  })
  it('shows the busy message when the AI stays busy', async () => {
    calls(json(503, { error: 'Busy.' }), json(503, { error: 'Busy.' }), json(503, { error: 'Busy.' }))
    expect(await ask()).toEqual({ error: 'Busy.' })
  })
})
