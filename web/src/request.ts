import type { Brief, OpenPoint, ProjectType, Reply } from '../../shared/types.ts'

const pause = (ms: number) => new Promise(done => setTimeout(done, ms))
/** The host answers with these while the server starts or restarts. */
const RESTARTING = [502, 503, 504]
const WAITS = [2000, 6000]

/** Sends a request. A dropped connection, a restarting server or a busy AI is tried again twice before the person sees an error. */
async function send<T>(url: string, data: unknown, read: (res: Response) => Promise<T | null>, waits: number[]): Promise<{ done: T } | { error: string }> {
  for (let n = 0; ; n++) {
    const last = n >= waits.length
    try {
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data), signal: AbortSignal.timeout(120_000) })
      const done = res.ok ? await read(res) : null
      if (done) return { done }
      if (last || !(res.ok || RESTARTING.includes(res.status))) {
        const body = res.ok ? null : await res.json().catch(() => null)
        return { error: body?.error ?? 'The server did not answer properly. Your text is still here. Please try again.' }
      }
    } catch (e) {
      if (last || (e as Error).name === 'TimeoutError') return { error: 'We could not reach the server. Check your internet and try again. Your text is still here.' }
    }
    await pause(waits[n]!)
  }
}
const withItems = async <T extends { items: unknown }>(res: Response) => {
  const body = await res.json().catch(() => null) as T | null
  return body?.items ? body : null
}

export type Answer = { brief: Brief } | { error: string }
export async function askForBrief(url: string, message: string, waits = WAITS): Promise<Answer> {
  const a = await send(url, { message }, withItems<Brief>, waits)
  return 'done' in a ? { brief: a.done } : a
}

export const askForReply = (url: string, data: { message: string; open: OpenPoint[]; projectType: ProjectType }, waits = WAITS) =>
  send(url, data, withItems<Reply>, waits)

/** Gets the brief as a PDF file. */
export const askForPdf = (url: string, title: string, { items, questions }: Brief, waits = WAITS) =>
  send(url, { title, items: items.map(({ earlier: _, ...i }) => i), questions }, async res => {
    const file = await res.blob()
    return file.type.includes('pdf') ? file : null
  }, waits)
