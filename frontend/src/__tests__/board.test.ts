import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { bootAs, deferred, stubBrowser, testRouter } from './helpers'

// The board: quick add, live reloads, keyboard moves and keyboard reordering (spec 15, F-34).
const api = vi.hoisted(() => ({ call: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), call: api.call }))

beforeAll(stubBrowser)
enableAutoUnmount(afterEach)
afterEach(() => {
  api.call.mockReset()
  vi.useRealTimers()
  document.body.innerHTML = ''
  localStorage.clear()
})

const base = { priority: 'No Priority', task_type: 'General Task', visibility: 'Company', modified: '2026-12-20 10:00:00', requested_by: 'emp@x.uz', assigned_to: 'dev@x.uz' }
const card = (name: string, status: string, extra: Record<string, unknown> = {}) => ({ ...base, name, title: `Task ${name}`, status, ...extra })

async function mountBoard(columns: Record<string, any[]>, other?: (method: string, args: any) => any) {
  await bootAs('developer')
  const router = await testRouter()
  api.call.mockImplementation(async (method: string, args: any) => {
    if (method === 'tasks.board')
      return { columns: Object.fromEntries((args?.statuses || []).map((s: string) => [s, { tasks: (columns[s] || []).map((t) => ({ ...t })), has_more: false }])), users: {} }
    if (method === 'tasks.list_tasks') return { tasks: (columns[args?.filters?.status?.[0]] || []).map((t) => ({ ...t })), users: {}, has_more: false }
    const r = other?.(method, args)
    if (r !== undefined) return r
    return []
  })
  const Board = (await import('@/components/task/Board.vue')).default
  const w = mount(Board, { props: { filters: {} }, global: { plugins: [router] }, attachTo: document.body })
  await flushPromises()
  return w
}

const calls = (method: string) => api.call.mock.calls.filter(([m]) => m === method)
const cardOrder = (w: any, status: string) => w.findAll(`[data-status="${status}"] [data-card]`).map((c: any) => c.attributes('data-card'))

describe('board', () => {
  it('pressing Enter twice while the first quick add is saving creates one task', async () => {
    const pending = deferred<any>()
    const w = await mountBoard({}, (method) => (method === 'tasks.create_task' ? pending.promise : undefined))
    const col = w.find('section[aria-label="To Do"]')
    await col.find('button[aria-label="Add task"]').trigger('click')
    const input = col.find('form input')
    await input.setValue('Order paper')
    await col.find('form').trigger('submit')
    await col.find('form').trigger('submit')
    expect(calls('tasks.create_task')).toHaveLength(1)
    pending.resolve({ ...card('FT-00051', 'To Do'), title: 'Order paper', users: {} })
    await flushPromises()
  })

  it('a live reload keeps the cards on screen instead of flashing skeletons', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const hold = deferred<any>()
    const w = await mountBoard({ 'To Do': [card('FT-00041', 'To Do')] })
    expect(w.findAll('.skeleton')).toHaveLength(0)
    // someone else changes a task: the board reloads quietly
    api.call.mockImplementation(async (method: string) => (method === 'tasks.board' ? hold.promise : []))
    const { useTasks } = await import('@/stores/tasks')
    useTasks().emit('FT-00099', 'changed')
    vi.advanceTimersByTime(900)
    await flushPromises()
    expect(calls('tasks.board')).toHaveLength(2) // the first load, then the quiet reload
    expect(w.findAll('.skeleton')).toHaveLength(0)
    expect(cardOrder(w, 'To Do')).toEqual(['FT-00041'])
    hold.resolve({ columns: {}, users: {} })
    await flushPromises()
  })

  it('a keyboard move the workflow does not allow says so', async () => {
    const w = await mountBoard({ Done: [card('FT-00042', 'Done')] })
    // Done is the last column: Shift+→ has nowhere to go and must not be silent
    await w.find('[data-card="FT-00042"]').trigger('keydown', { key: 'ArrowRight', shiftKey: true })
    await flushPromises()
    const { useUI } = await import('@/stores/ui')
    expect(useUI().toasts.map((t) => t.text).join(' ')).toMatch(/cannot move/i)
    expect(calls('tasks.move_task')).toHaveLength(0)
  })

  it('Shift+↓ moves a card one place down in its column and saves the order', async () => {
    const w = await mountBoard(
      { 'To Do': [card('FT-00043', 'To Do'), card('FT-00044', 'To Do'), card('FT-00045', 'To Do')] },
      (method, args) => (method === 'tasks.move_task' ? { ...card(args.name, args.status), users: {} } : undefined),
    )
    await w.find('[data-card="FT-00043"]').trigger('keydown', { key: 'ArrowDown', shiftKey: true })
    await flushPromises()
    expect(cardOrder(w, 'To Do')).toEqual(['FT-00044', 'FT-00043', 'FT-00045'])
    const [, args] = calls('tasks.move_task')[0]
    expect(args).toMatchObject({ name: 'FT-00043', status: 'To Do', before: 'FT-00044', after: 'FT-00045' })
    // Focus follows the card, so pressing Shift+↓ again moves the same card on.
    expect((document.activeElement as HTMLElement | null)?.dataset.card).toBe('FT-00043')
  })

  it('Shift+↑ on the first card does nothing and sends nothing', async () => {
    const w = await mountBoard({ 'To Do': [card('FT-00043', 'To Do'), card('FT-00044', 'To Do')] })
    await w.find('[data-card="FT-00043"]').trigger('keydown', { key: 'ArrowUp', shiftKey: true })
    await flushPromises()
    expect(cardOrder(w, 'To Do')).toEqual(['FT-00043', 'FT-00044'])
    expect(calls('tasks.move_task')).toHaveLength(0)
  })
})
