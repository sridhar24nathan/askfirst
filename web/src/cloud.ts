import { MAX_DRAFTS, type Draft } from './drafts.ts'

export interface Store { load(): Promise<Draft[]>; save(list: Draft[]): Promise<void>; remove(ids: string[]): Promise<void> }

/** Keeps the briefs on screen and the briefs in the account the same. Nothing is called saved until the account says so. */
export class Cloud {
  list: Draft[] = []
  loaded = false
  problem: '' | 'load' | 'save' = ''
  private saved = new Map<string, Draft>()
  private timer?: ReturnType<typeof setTimeout>
  private running: Promise<boolean> | null = null
  private closed = false

  constructor(private store: Store, private changed: () => void, private wait = 700, private retry = 5000) {}

  private pending() {
    const here = new Set(this.list.map(d => d.id))
    return { save: this.list.filter(d => this.saved.get(d.id) !== d), remove: [...this.saved.keys()].filter(id => !here.has(id)) }
  }
  get dirty() { const p = this.pending(); return p.save.length + p.remove.length > 0 }

  set(next: (list: Draft[]) => Draft[]) {
    this.list = next(this.list).slice(0, MAX_DRAFTS)
    this.later(this.wait)
    this.changed()
  }

  /** Gets the account's briefs. Anything changed here and not saved yet wins over the older copy. */
  async load() {
    try {
      const remote = await this.store.load()
      if (this.closed) return
      const mine = this.pending(), skip = new Set([...mine.save.map(d => d.id), ...mine.remove])
      this.list = [...mine.save, ...remote.filter(d => !skip.has(d.id))].sort((a, b) => b.at - a.at).slice(0, MAX_DRAFTS)
      this.saved = new Map(remote.map(d => [d.id, d]))
      this.loaded = true
      if (this.problem === 'load') this.problem = ''
    } catch { if (!this.loaded) this.problem = 'load' }
    if (!this.closed) this.changed()
  }

  /** Saves everything that is waiting. Returns false when something could not be saved. */
  flush(): Promise<boolean> {
    clearTimeout(this.timer)
    return this.running ??= this.work().finally(() => { this.running = null })
  }

  close() { this.closed = true; clearTimeout(this.timer) }

  private later(ms: number) { clearTimeout(this.timer); if (!this.closed) this.timer = setTimeout(() => void this.flush(), ms) }

  private async work() {
    try {
      while (this.dirty && !this.closed) {
        const { save, remove } = this.pending()
        if (save.length) { await this.store.save(save); for (const d of save) this.saved.set(d.id, d) }
        if (remove.length) { await this.store.remove(remove); for (const id of remove) this.saved.delete(id) }
      }
      if (this.problem === 'save') { this.problem = ''; this.changed() }
      return !this.dirty
    } catch {
      this.problem = 'save'
      this.later(this.retry)
      this.changed()
      return false
    }
  }
}
