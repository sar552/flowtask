import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { bootAs, stubBrowser } from './helpers'

// F-47: a timer started or stopped in another tab or device shows here without a refresh.
// F-48: several pushes in one burst keep their own kind (a new task is not reported as "changed").
const api = vi.hoisted(() => ({ call: vi.fn() }))
const rt = vi.hoisted(() => ({ fns: [] as { event: string; fn: (m: any) => void }[] }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), call: api.call }))
vi.mock('@/lib/realtime', async (original) => ({
  ...(await original<typeof import('@/lib/realtime')>()),
  onRealtime: (event: string, fn: (m: any) => void) => {
    rt.fns.push({ event, fn })
    return () => undefined
  },
}))
const push = (event: string, msg: unknown) => rt.fns.filter((f) => f.event === event).forEach((f) => f.fn(msg))

beforeAll(stubBrowser)
afterEach(() => {
  api.call.mockReset()
  rt.fns.length = 0
  vi.useRealTimers()
})

describe('live updates', () => {
  it('a timer started in another tab appears without a refresh', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
    await bootAs('developer')
    api.call.mockImplementation(async (method: string) => {
      if (method === 'time.get_timer') return { entry: { name: 'TE-1', task: 'FT-00050', task_title: 'Backup', started_at: '2026-12-20 11:00:00' }, review: [] }
      return {}
    })
    const { useTimer } = await import('@/stores/timer')
    const timer = useTimer()
    expect(timer.entry).toBeNull()
    push('flowtask', { kind: 'timer' })
    push('flowtask', { kind: 'timer' })
    await vi.advanceTimersByTimeAsync(1000)
    await flushPromises()
    expect(api.call.mock.calls.filter((c) => c[0] === 'time.get_timer')).toHaveLength(1)
    expect(timer.entry?.task).toBe('FT-00050')
  })

  it('a timer push does not make the sidebar counters reload', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await bootAs('developer')
    api.call.mockResolvedValue({})
    const { useCounts } = await import('@/stores/counts')
    useCounts()
    push('flowtask', { kind: 'timer' })
    await vi.advanceTimersByTimeAsync(3000)
    expect(api.call.mock.calls.filter((c) => c[0] === 'tasks.counts')).toHaveLength(0)
  })

  it('each task in one burst keeps its own event', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await bootAs('developer')
    api.call.mockImplementation(async (method: string, args: any) => {
      if (method === 'tasks.get_task') return { name: args.name, title: args.name, status: 'Inbox', priority: 'No Priority', task_type: 'Bug', visibility: 'Company', modified: '2026-12-20 12:00:00', users: {} }
      return {}
    })
    const { useTasks } = await import('@/stores/tasks')
    const store = useTasks()
    const seen: Record<string, string> = {}
    store.subscribe((name, event) => (seen[name] = event))
    push('flowtask', { kind: 'task', task: 'FT-00051', event: 'created' })
    push('flowtask', { kind: 'task', task: 'FT-00052', event: 'changed' })
    await vi.advanceTimersByTimeAsync(400)
    await flushPromises()
    expect(seen).toEqual({ 'FT-00051': 'created', 'FT-00052': 'changed' })
  })

  it('a task created and then changed in one burst is still reported as created', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await bootAs('developer')
    api.call.mockImplementation(async (method: string, args: any) => {
      if (method === 'tasks.get_task') return { name: args.name, title: args.name, status: 'Inbox', priority: 'No Priority', task_type: 'Bug', visibility: 'Company', modified: '2026-12-20 12:00:00', users: {} }
      return {}
    })
    const { useTasks } = await import('@/stores/tasks')
    const store = useTasks()
    const seen: Record<string, string> = {}
    store.subscribe((name, event) => (seen[name] = event))
    push('flowtask', { kind: 'task', task: 'FT-00053', event: 'created' })
    push('flowtask', { kind: 'task', task: 'FT-00053', event: 'changed' })
    await vi.advanceTimersByTimeAsync(400)
    await flushPromises()
    expect(seen).toEqual({ 'FT-00053': 'created' })
  })
})
