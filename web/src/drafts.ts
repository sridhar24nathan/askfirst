import type { Brief } from '../../shared/types.ts'

/** Drafts live only in this browser. Nothing is saved on the server. */
export interface Draft { id: string; title: string; at: number; brief: Brief }

const KEY = 'askfirst-drafts'

export function loadDrafts(): Draft[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(list) ? list.filter(d => d?.id && Array.isArray(d.brief?.items) && Array.isArray(d.brief?.questions)) : []
  } catch { return [] }
}

/** Returns false when the browser refuses to save, for example when storage is full. */
export function saveDrafts(list: Draft[]): boolean {
  try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, 30))); return true } catch { return false }
}
