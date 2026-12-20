import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { bootAs, stubBrowser, testRouter } from './helpers'

// Spec §8/§16: staff see and change a task's start date and team in the task panel; an employee sees neither.
const api = vi.hoisted(() => ({ call: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), call: api.call }))

beforeAll(stubBrowser)
enableAutoUnmount(afterEach)
afterEach(() => {
  api.call.mockReset()
  document.body.innerHTML = ''
})

const TASK = { name: 'FT-00080', title: 'Move the server', description: '', status: 'To Do', priority: 'Medium', task_type: 'General Task', visibility: 'Company', modified: '2026-12-20 10:00:00', start_date: '2026-12-22', team: 'Backend', attachments: [], subtasks: [], checklist: [], followers: [], tags: [], users: {} }

async function mountDetail(level: string, can: Record<string, number>) {
  await bootAs(level)
  const router = await testRouter()
  await router.push('/all?task=FT-00080')
  api.call.mockImplementation(async (method: string, args: any) => {
    if (method === 'tasks.get_task') return { ...TASK, can }
    if (method === 'comments.timeline') return { items: [], users: {} }
    if (method === 'workspace.list_teams') return [{ name: 'Backend', team_name: 'Backend', disabled: 0 }, { name: 'Support', team_name: 'Support', disabled: 0 }]
    if (method === 'tasks.update_task') return { ...TASK, ...args.values, can, modified: '2026-12-20 10:01:00' }
    return []
  })
  const TaskDetail = (await import('@/components/task/TaskDetail.vue')).default
  const w = mount(TaskDetail, { props: { name: 'FT-00080', mode: 'drawer' }, global: { plugins: [router] }, attachTo: document.body })
  await flushPromises()
  return w
}
const updates = () => api.call.mock.calls.filter(([m]) => m === 'tasks.update_task').map(([, a]) => a.values)

describe('task panel planning fields', () => {
  it('a developer changes the start date', async () => {
    const w = await mountDetail('developer', { edit: 1, follow: 1, plan: 1 })
    // picked like the due date: the button names the date, its menu holds a date field
    const start = [...document.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') || '').startsWith('Start date'))!
    expect(start.getAttribute('aria-label')).toBe('Start date: 22 Dec')
    start.click()
    await flushPromises()
    const field = document.querySelector<HTMLInputElement>('[role=dialog] input[type=date], input[type=date]')!
    expect(field.value).toBe('2026-12-22')
    field.value = '2026-12-23'
    field.dispatchEvent(new Event('change'))
    await flushPromises()
    expect(updates()).toContainEqual({ start_date: '2026-12-23' })
    expect(w.text()).toBeTruthy()
  })

  it('a developer moves the task to another team', async () => {
    const w = await mountDetail('developer', { edit: 1, follow: 1, plan: 1 })
    const team = [...document.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Team: Backend')!
    expect(team).toBeTruthy()
    team.click()
    await flushPromises()
    ;[...document.querySelectorAll<HTMLElement>('[role=option]')].find((o) => o.textContent?.includes('Support'))!.click()
    await flushPromises()
    expect(updates()).toContainEqual({ team: 'Support' })
    expect(w.text()).toBeTruthy()
  })

  it('an employee sees neither field', async () => {
    const w = await mountDetail('requester', { edit: 1, follow: 1 })
    expect(w.text()).not.toContain('Start date')
    expect([...document.querySelectorAll('button')].some((b) => (b.getAttribute('aria-label') || '').startsWith('Start date'))).toBe(false)
    expect([...document.querySelectorAll('button')].some((b) => (b.getAttribute('aria-label') || '').startsWith('Team'))).toBe(false)
  })
})
