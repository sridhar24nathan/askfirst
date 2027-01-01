import type { Brief } from '../../shared/types.ts'

/** Without a login, drafts live only in this browser. See cloud.ts for accounts. */
export interface Draft { id: string; title: string; at: number; brief: Brief }

export const MAX_DRAFTS = 100

const KEY = 'askfirst-drafts'

export const isDraft = (d: Draft) => !!d?.id && Array.isArray(d.brief?.items) && Array.isArray(d.brief?.questions)

export function loadDrafts(): Draft[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(list) ? list.filter(isDraft) : []
  } catch { return [] }
}

/** Returns false when the browser refuses to save, for example when storage is full. */
export function saveDrafts(list: Draft[]): boolean {
  const save = (drafts: Draft[]) => { try { localStorage.setItem(KEY, JSON.stringify(drafts)); return true } catch { return false } }
  const kept = list.slice(0, MAX_DRAFTS)
  // When the browser's storage is full, the briefs matter more than the old versions of older briefs.
  return save(kept) || save(kept.map((d, n) => n < 5 ? d : { ...d, brief: { ...d.brief, versions: undefined } }))
}

/** Finds briefs that contain every word typed, in the title, the message or any line. */
export function searchDrafts(list: Draft[], query: string): Draft[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  return list.filter(d => {
    const text = [d.title, d.brief.message, ...(d.brief.replies ?? []).map(r => r.text), ...d.brief.items.map(i => `${i.label} ${i.value}`), ...d.brief.questions.map(q => q.text)].join(' ').toLowerCase()
    return words.every(w => text.includes(w))
  })
}
