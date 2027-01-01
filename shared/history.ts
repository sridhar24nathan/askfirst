import type { Brief, Item, Version } from './types.ts'

export const MAX_VERSIONS = 10
const SITTING = 10 * 60_000 // edits less than 10 minutes apart belong to one version

const snapshot = (b: Brief, madeAt: number): Version =>
  ({ name: b.now?.name ?? 'First brief', at: b.now?.at ?? madeAt, items: b.items, questions: b.questions, unused: b.unused })

/** Moves the brief to its next state and keeps the one before it. The first brief is never dropped. */
export function step(before: Brief, next: Brief, name: string, at: number, madeAt: number): Brief {
  const sitting = name === 'Your edits' && before.now?.name === name && at - before.now.at < SITTING
  if (sitting) return { ...next, versions: before.versions, now: { name, at } }
  const all = [...(before.versions ?? []), snapshot(before, madeAt)]
  const versions = all.length > MAX_VERSIONS ? [all[0]!, ...all.slice(1 - MAX_VERSIONS)] : all
  // An account keeps at most 200,000 characters for one brief, so very long briefs keep fewer versions.
  while (versions.length > 1 && JSON.stringify({ ...next, versions }).length > 150_000) versions.splice(1, 1)
  return { ...next, versions, now: { name, at } }
}

export const bringBack = (b: Brief, v: Version, at: number, madeAt: number): Brief =>
  step(b, { ...b, items: v.items, questions: v.questions, unused: v.unused }, `Brought back: ${v.name.replace(/^Brought back: /, '')}`, at, madeAt)

export interface Change { kind: 'added' | 'removed' | 'changed'; before?: Item; after?: Item }

/** Which lines differ between two states. */
export function changes(a: Item[], b: Item[]): Change[] {
  const old = new Map(a.map(i => [i.id, i])), now = new Set(b.map(i => i.id))
  return [
    ...b.flatMap((i): Change[] => {
      const was = old.get(i.id)
      if (!was) return [{ kind: 'added', after: i }]
      return was.status !== i.status || was.value !== i.value || was.label !== i.label ? [{ kind: 'changed', before: was, after: i }] : []
    }),
    ...a.filter(i => !now.has(i.id)).map((i): Change => ({ kind: 'removed', before: i })),
  ]
}

/** Every state from newest to oldest, each with what changed since the one before it. */
export function timeline(b: Brief, madeAt: number) {
  const all = [...(b.versions ?? []), snapshot(b, madeAt)]
  return all.map((v, n) => ({ ...v, current: n === all.length - 1, changes: n ? changes(all[n - 1]!.items, v.items) : [] })).reverse()
}
