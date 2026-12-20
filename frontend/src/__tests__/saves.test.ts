import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { bootAs, deferred, stubBrowser } from './helpers'

// A-08 / F-03: two quick edits of one task are not a conflict. The second save waits for the first
// and sends the timestamp the first one returned. A real edit from an older copy is still refused.
const api = vi.hoisted(() => ({ call: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), call: api.call }))

beforeAll(stubBrowser)
afterEach(() => api.call.mockReset())

const base = { name: 'FT-00070', title: 'Printer', status: 'To Do', priority: 'Low', task_type: 'Bug', visibility: 'Company', modified: '2026-12-20 10:00:00', users: {} }

describe('saving one task twice in quick succession', () => {
  it('sends the second save after the first, with the timestamp the first returned', async () => {
    await bootAs('developer', 'dev@x.uz')
    const first = deferred<any>()
    const sent: any[] = []
    api.call.mockImplementation((method: string, args: any) => {
      if (method !== 'tasks.update_task') return Promise.resolve([])
      sent.push({ ...args })
      if (sent.length === 1) return first.promise
      return Promise.resolve({ ...base, priority: 'High', status: 'In Progress', modified: '2026-12-20 10:00:02' })
    })
    const { useTasks } = await import('@/stores/tasks')
    const { useUI } = await import('@/stores/ui')
    const store = useTasks()
    store.upsert([{ ...base }] as any)

    const a = store.update('FT-00070', { priority: 'High' })
    const b = store.update('FT-00070', { status: 'In Progress' })
    await new Promise((r) => setTimeout(r, 0))
    // the second save has not gone out while the first is on its way
    expect(sent).toHaveLength(1)
    // both changes show at once
    expect(store.byName['FT-00070'].priority).toBe('High')
    expect(store.byName['FT-00070'].status).toBe('In Progress')

    first.resolve({ ...base, priority: 'High', modified: '2026-12-20 10:00:01' })
    await Promise.all([a, b])
    expect(sent).toHaveLength(2)
    expect(sent[0].modified).toBe('2026-12-20 10:00:00')
    expect(sent[1].modified).toBe('2026-12-20 10:00:01')
    expect(store.byName['FT-00070']).toMatchObject({ priority: 'High', status: 'In Progress', modified: '2026-12-20 10:00:02' })
    expect(useUI().toasts.filter((t) => t.kind === 'error')).toHaveLength(0)
  })

  it('still refuses an edit from an older copy, puts the old value back and says so', async () => {
    await bootAs('developer', 'dev@x.uz')
    const { ApiError } = await import('@/lib/api')
    api.call.mockImplementation((method: string) => {
      if (method === 'tasks.update_task') return Promise.reject(new ApiError('Someone else changed this task. Reload and try again.', 'TimestampMismatchError', 417))
      if (method === 'tasks.get_task') return Promise.resolve({ ...base, title: 'Changed elsewhere', modified: '2026-12-20 10:05:00' })
      return Promise.resolve([])
    })
    const { useTasks } = await import('@/stores/tasks')
    const { useUI } = await import('@/stores/ui')
    const store = useTasks()
    store.upsert([{ ...base }] as any)

    await expect(store.update('FT-00070', { priority: 'Urgent' })).rejects.toBeInstanceOf(ApiError)
    expect(store.byName['FT-00070'].priority).toBe('Low')
    expect(store.byName['FT-00070'].title).toBe('Changed elsewhere')
    expect(useUI().toasts.some((t) => t.kind === 'error')).toBe(true)
  })
})
