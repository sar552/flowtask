import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { bootAs, stubBrowser, testRouter } from './helpers'

// The task panel's fields read top to bottom in three named groups (Work, Request, Organize).
// Empty values all read "+ Choose" when they can be set and "—" when they cannot; the start date and
// the estimate are picked like the due date instead of raw browser inputs.
const api = vi.hoisted(() => ({ call: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), call: api.call }))

beforeAll(stubBrowser)
enableAutoUnmount(afterEach)
afterEach(() => {
  api.call.mockReset()
  document.body.innerHTML = ''
})

const BASE = {
  name: 'FT-00090',
  title: 'Invoice does not submit',
  description: '',
  status: 'To Do',
  priority: 'No Priority',
  task_type: 'Bug',
  requested_urgency: 'Medium',
  requested_by: 'emp@x.uz',
  owner: 'emp@x.uz',
  visibility: 'Standard',
  modified: '2026-12-20 10:00:00',
  creation: '2026-12-20 09:00:00',
  attachments: [],
  subtasks: [],
  checklist: [],
  followers: [],
  tags: [],
  users: {},
}
const PLAN = { edit: 1, follow: 1, plan: 1, manage_followers: 1 }

async function mountDetail(level: string, can: Record<string, number>, task: Record<string, unknown> = {}) {
  await bootAs(level)
  const router = await testRouter()
  await router.push('/all?task=FT-00090')
  const doc = { ...BASE, ...task }
  api.call.mockImplementation(async (method: string, args: any) => {
    if (method === 'tasks.get_task') return { ...doc, can }
    if (method === 'comments.timeline') return { items: [], users: {} }
    if (method === 'tasks.update_task') return { ...doc, ...args.values, can, modified: '2026-12-20 10:01:00' }
    return []
  })
  const TaskDetail = (await import('@/components/task/TaskDetail.vue')).default
  const w = mount(TaskDetail, { props: { name: 'FT-00090', mode: 'drawer' }, global: { plugins: [router] }, attachTo: document.body })
  await flushPromises()
  return w
}
const updates = () => api.call.mock.calls.filter(([m]) => m === 'tasks.update_task').map(([, a]) => a.values)
/** Group heading → the field labels under it, in order. */
function groups() {
  return Object.fromEntries(
    [...document.querySelectorAll<HTMLElement>('[data-prop-group]')].map((g) => [
      g.querySelector('h3')!.textContent!.trim(),
      [...g.querySelectorAll('dt')].map((d) => d.textContent!.trim()),
    ]),
  )
}
/** The value cell next to a field label. */
function value(label: string) {
  const dt = [...document.querySelectorAll('dt')].find((d) => d.textContent!.trim() === label)
  return dt?.nextElementSibling as HTMLElement | undefined
}
const buttonIn = (label: string) => value(label)!.querySelector('button') as HTMLButtonElement
async function choose(label: string, option: string) {
  buttonIn(label).click()
  await flushPromises()
  const el = [...document.querySelectorAll<HTMLElement>('[role=option], [role=menuitem], button')].find((o) => o.textContent?.trim().startsWith(option))
  expect(el, `${option} in the ${label} menu`).toBeTruthy()
  el!.click()
  await flushPromises()
}

describe('task panel field groups', () => {
  it('a developer reads Work, Request and Organize top to bottom, in one column', async () => {
    await mountDetail('developer', PLAN)
    expect(groups()).toEqual({
      Work: ['Status', 'Assignee', 'Priority', 'Due date', 'Start date', 'Estimate'],
      Request: ['Requester', 'Type', 'Requested urgency'],
      Organize: ['Project', 'Team', 'Followers', 'Tags'],
    })
    // one label column and one value column: no second pair of columns
    for (const dl of document.querySelectorAll('[data-prop-group] dl')) expect(dl.className).not.toMatch(/grid-cols-\[[^\]]*_[^\]]*_[^\]]*\]/)
  })

  it('an employee sees only their part: no planning fields and no Organize group', async () => {
    await mountDetail('requester', { edit: 1, follow: 1 }, { status: 'Inbox', owner: 'dev@x.uz', requested_by: 'dev@x.uz', followers: ['boss@x.uz'] })
    expect(groups()).toEqual({
      Work: ['Status', 'Assignee', 'Due date'],
      Request: ['Requester', 'Type', 'Requested urgency', 'Followers'],
    })
  })

  it('a personal task has no Request group; its type is organised with the rest', async () => {
    await mountDetail('developer', PLAN, { visibility: 'Private', owner: 'dev@x.uz', assigned_to: 'dev@x.uz', task_type: 'Personal Task' })
    const g = groups()
    expect(Object.keys(g)).toEqual(['Work', 'Organize'])
    expect(g.Organize[0]).toBe('Type')
  })
})

describe('task panel empty values', () => {
  it('every empty value a developer can set reads "+ Choose"', async () => {
    await mountDetail('developer', PLAN)
    for (const label of ['Assignee', 'Priority', 'Start date', 'Estimate', 'Project', 'Team']) {
      expect(value(label)!.textContent!.replace(/\s+/g, ' ').trim(), label).toBe('Choose')
      expect(value(label)!.querySelector('svg.lucide-plus, [data-empty-plus]'), label).toBeTruthy()
    }
  })

  it('an empty value that cannot be changed reads "—", not an invitation', async () => {
    await mountDetail('developer', { edit: 1, follow: 1 }, { status: 'Done' })
    for (const label of ['Assignee', 'Priority', 'Start date', 'Estimate', 'Project', 'Team']) {
      expect(value(label)!.textContent!.trim(), label).toBe('—')
    }
  })
})

describe('start date and estimate', () => {
  it('the start date is picked from the same menu as the due date', async () => {
    await mountDetail('developer', PLAN)
    expect(value('Start date')!.querySelector('input[type=date]')).toBeNull()
    const { addDays, today } = await import('@/lib/dates')
    await choose('Start date', 'Tomorrow')
    expect(updates()).toContainEqual({ start_date: addDays(today(), 1) })
  })

  it('a start date in the past is not shown as overdue', async () => {
    await mountDetail('developer', PLAN, { start_date: '2026-12-01' })
    expect(buttonIn('Start date').className).not.toMatch(/text-danger/)
  })

  it('the estimate shows hours and minutes and is picked from presets', async () => {
    await mountDetail('developer', PLAN, { estimated_minutes: 90 })
    expect(value('Estimate')!.textContent!.trim()).toBe('1h 30m')
    await choose('Estimate', '2h')
    expect(updates()).toContainEqual({ estimated_minutes: 120 })
  })

  it('a custom estimate is typed in minutes, and it can be cleared', async () => {
    await mountDetail('developer', PLAN, { estimated_minutes: 30 })
    buttonIn('Estimate').click()
    await flushPromises()
    const input = document.querySelector<HTMLInputElement>('input[aria-label="Estimate in minutes"]')!
    input.value = '75'
    input.dispatchEvent(new Event('input'))
    input.form!.dispatchEvent(new Event('submit', { cancelable: true }))
    await flushPromises()
    expect(updates()).toContainEqual({ estimated_minutes: 75 })
    await choose('Estimate', 'No estimate')
    expect(updates()).toContainEqual({ estimated_minutes: null })
  })
})
