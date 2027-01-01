import { describe, expect, it } from 'vitest'
import { Cloud, type Store } from '../web/src/cloud.ts'
import type { Draft } from '../web/src/drafts.ts'

const draft = (id: string, at = 1, title = id): Draft => ({ id, at, title, brief: { message: '', projectType: 'other', questions: [], unused: [], rejected: [], sentenceCount: 1, items: [] } })
function setup(start: Draft[] = []) {
  const held = new Map(start.map(d => [d.id, d]))
  const state = { held, down: false }
  const check = () => { if (state.down) throw new Error('down') }
  const store: Store = {
    async load() { check(); return [...held.values()].map(d => ({ ...d })) },
    async save(list) { check(); for (const d of list) held.set(d.id, d) },
    async remove(ids) { check(); for (const id of ids) held.delete(id) },
  }
  return { state, cloud: new Cloud(store, () => {}, 1e6, 1e6) }
}

describe('account history', () => {
  it('saves new, changed and deleted briefs', async () => {
    const { state, cloud } = setup([draft('old'), draft('gone')])
    await cloud.load()
    cloud.set(l => [draft('new', 2), ...l.filter(d => d.id !== 'gone').map(d => ({ ...d, title: 'changed' }))])
    expect(await cloud.flush()).toBe(true)
    expect([...state.held.keys()].sort()).toEqual(['new', 'old'])
    expect(state.held.get('old')!.title).toBe('changed')
  })
  it('says so when saving fails, keeps the change, and saves it later', async () => {
    const { state, cloud } = setup()
    await cloud.load()
    state.down = true
    cloud.set(() => [draft('a')])
    expect(await cloud.flush()).toBe(false)
    expect([cloud.problem, cloud.dirty, cloud.list.length]).toEqual(['save', true, 1])
    state.down = false
    expect(await cloud.flush()).toBe(true)
    expect([cloud.problem, state.held.has('a')]).toEqual(['', true])
  })
  it('never deletes saved briefs because they failed to open', async () => {
    const { state, cloud } = setup([draft('a'), draft('b')])
    state.down = true
    await cloud.load()
    expect(cloud.problem).toBe('load')
    state.down = false
    cloud.set(l => [draft('c', 5), ...l])
    await cloud.flush()
    expect(state.held.size).toBe(3)
    await cloud.load()
    expect(cloud.list.map(d => d.id)).toEqual(['c', 'a', 'b'])
  })
  it('keeps unsaved edits when newer briefs arrive from another device', async () => {
    const { state, cloud } = setup([draft('a')])
    await cloud.load()
    cloud.set(l => l.map(d => ({ ...d, title: 'mine' })))
    state.held.set('phone', draft('phone', 9))
    await cloud.load()
    expect(cloud.list.map(d => d.title)).toEqual(['phone', 'mine'])
  })
  it('does nothing after it is closed', async () => {
    const { state, cloud } = setup()
    cloud.set(() => [draft('a')])
    cloud.close()
    await cloud.flush()
    expect(state.held.size).toBe(0)
  })
})
