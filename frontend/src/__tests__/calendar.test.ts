import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { bootAs, stubBrowser, testRouter } from './helpers'

// F-49: rescheduling works without HTML5 drag (keyboard, touch, Firefox), and "+" shows on touch screens.
const api = vi.hoisted(() => ({ call: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), call: api.call }))

beforeAll(stubBrowser)
enableAutoUnmount(afterEach)
afterEach(() => {
  api.call.mockReset()
  document.body.innerHTML = ''
  window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }) as any
})

const TASK = { name: 'FT-00060', title: 'Renew domain', status: 'To Do', priority: 'Medium', task_type: 'General Task', visibility: 'Company', due_date: '2026-12-16', modified: '2026-12-20 10:00:00' }

async function calendar(narrow = false) {
  window.matchMedia = vi.fn().mockReturnValue({ matches: narrow, addEventListener: () => {}, removeEventListener: () => {} }) as any
  await bootAs('developer')
  const router = await testRouter()
  await router.push(narrow ? '/calendar?mode=week&d=2026-12-16' : '/calendar?d=2026-12-16')
  api.call.mockImplementation(async (method: string, args: any) => {
    if (method === 'tasks.calendar') return { tasks: [{ ...TASK }], has_more: false, users: {} }
    if (method === 'tasks.update_task') return { ...TASK, ...args.values, modified: '2026-12-20 10:00:01', users: {} }
    return []
  })
  const View = (await import('@/views/CalendarView.vue')).default
  const w = mount(View, { global: { plugins: [router] }, attachTo: document.body })
  await flushPromises()
  return w
}
const updates = () => api.call.mock.calls.filter((c) => c[0] === 'tasks.update_task').map((c) => c[1].values)

describe('calendar rescheduling', () => {
  it('task chips are not <button>s, so Firefox can drag them', async () => {
    const w = await calendar()
    const chip = w.find('[data-cal-task="FT-00060"]')
    expect(chip.exists()).toBe(true)
    expect(chip.element.tagName).not.toBe('BUTTON')
    expect(chip.attributes('draggable')).toBe('true')
    expect(chip.attributes('role')).toBe('button')
    expect(chip.attributes('tabindex')).toBe('0')
  })

  it('Shift+arrows move a focused chip by a day or a week', async () => {
    const w = await calendar()
    await w.find('[data-cal-task="FT-00060"]').trigger('keydown', { key: 'ArrowRight', shiftKey: true })
    await flushPromises()
    await w.find('[data-cal-task="FT-00060"]').trigger('keydown', { key: 'ArrowDown', shiftKey: true })
    await flushPromises()
    expect(updates()).toEqual([{ due_date: '2026-12-17' }, { due_date: '2026-12-24' }])
  })

  it('Enter on a chip opens the task', async () => {
    const w = await calendar()
    const router = (w.vm as any).$router
    await w.find('[data-cal-task="FT-00060"]').trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(router.currentRoute.value.query.task).toBe('FT-00060')
  })

  it('on phones each task in the day list has a date picker to move it', async () => {
    const w = await calendar(true)
    const picker = w.findAll('button').find((b) => (b.attributes('aria-label') || '').startsWith('Move to date'))
    expect(picker, 'a Move to date control').toBeTruthy()
  })

  it('the per-day + is not hidden from touch screens', async () => {
    const w = await calendar()
    const plus = w.findAll('button').find((b) => (b.attributes('aria-label') || '').startsWith('New task on'))!
    const cls = [...plus.element.classList]
    expect(cls).not.toContain('opacity-0')
  })
})
