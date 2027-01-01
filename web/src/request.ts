import type { Brief } from '../../shared/types.ts'

const pause = (ms: number) => new Promise(done => setTimeout(done, ms))
/** The host answers with these while the server starts or restarts. */
const RESTARTING = [502, 503, 504]

export type Answer = { brief: Brief } | { error: string }

/** Asks for a brief. A dropped connection, a restarting server or a busy AI is tried again twice before the person sees an error. */
export async function askForBrief(url: string, message: string, waits = [2000, 6000]): Promise<Answer> {
  for (let n = 0; ; n++) {
    const last = n >= waits.length
    try {
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message }), signal: AbortSignal.timeout(120_000) })
      const body = await res.json().catch(() => null)
      if (res.ok && body?.items) return { brief: body }
      if (last || !(res.ok || RESTARTING.includes(res.status))) return { error: body?.error ?? 'The server did not answer properly. Your text is still here. Please try again.' }
    } catch (e) {
      if (last || (e as Error).name === 'TimeoutError') return { error: 'We could not reach the server. Check your internet and try again. Your text is still here.' }
    }
    await pause(waits[n]!)
  }
}
