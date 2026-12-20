import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { bootAs, stubBrowser, testRouter } from './helpers'

// Only the server calls are faked; components and stores are the real ones.
const api = vi.hoisted(() => ({ call: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), call: api.call }))

beforeAll(stubBrowser)
enableAutoUnmount(afterEach)
afterEach(() => {
  api.call.mockReset()
  document.body.innerHTML = ''
})

const request = { name: 'FT-00030', title: 'Printer is offline', status: 'Inbox', priority: 'No Priority', task_type: 'Bug', visibility: 'Company', modified: '2026-12-20 10:00:00', requested_by: 'emp@x.uz', assigned_to: null }
const sentActions = () => api.call.mock.calls.filter((c) => c[0] === 'tasks.task_action').map((c) => c[1])

async function inboxRow() {
  await bootAs('developer', 'dev@x.uz')
  const router = await testRouter()
  const { useTasks } = await import('@/stores/tasks')
  useTasks().upsert([{ ...request }] as any)
  api.call.mockImplementation(async (method: string, args: any) => {
    if (method === 'workspace.list_projects') return [{ name: 'P-0001', project_name: 'Website', color: '#5B5BD6' }]
    if (method === 'tasks.task_action') return { ...request, status: 'To Do', ...args.values, modified: '2026-12-20 10:05:00', users: {} }
    return {}
  })
  const InboxActions = (await import('@/components/task/InboxActions.vue')).default
  const w = mount(InboxActions, { props: { name: 'FT-00030' }, global: { plugins: [router] }, attachTo: document.body })
  const { useUI } = await import('@/stores/ui')
  return { w, ui: useUI() }
}
const button = (label: string) => [...document.querySelectorAll('button')].find((b) => b.getAttribute('title') === label || b.getAttribute('aria-label') === label || b.textContent?.trim() === label) as HTMLButtonElement

describe('task IDs typed by hand', () => {
  it('turns 12, ft12 and a pasted link into FT-00012', async () => {
    const { normalizeTaskId } = await import('@/lib/taskId')
    for (const typed of ['12', ' ft12 ', 'FT-12', 'ft-00012', 'https://erp.example.uz/flowtask/task/FT-00012', '/flowtask/tasks?task=FT-00012']) {
      expect(normalizeTaskId(typed)).toBe('FT-00012')
    }
    expect(normalizeTaskId('FT-123456')).toBe('FT-123456')
    expect(normalizeTaskId('')).toBe('')
  })
})

describe('inbox quick actions', () => {
  it('Take accepts the request and assigns it to me in one click', async () => {
    await inboxRow()
    button('Accept and assign to me').click()
    await flushPromises()
    expect(sentActions()).toEqual([expect.objectContaining({ action: 'accept', values: { assigned_to: 'dev@x.uz' } })])
  })

  it('Accept lets me set the owner, priority, deadline and project first', async () => {
    const { w } = await inboxRow()
    button('Accept…').click()
    await flushPromises()
    expect(sentActions()).toEqual([])
    const form = w.findComponent({ name: 'AcceptForm' })
    expect(form.exists()).toBe(true)
    const pickers = await Promise.all(['PriorityPicker', 'DuePicker', 'ProjectPicker'].map(async (n) => (await import(`@/components/task/${n}.vue`)).default))
    form.findComponent(pickers[0]).vm.$emit('change', 'High')
    form.findComponent(pickers[1]).vm.$emit('change', '2026-12-25')
    form.findComponent(pickers[2]).vm.$emit('change', 'P-0001')
    await flushPromises()
    ;[...document.querySelectorAll('[data-test=accept-submit]')].forEach((b) => (b as HTMLButtonElement).click())
    await flushPromises()
    expect(sentActions()).toEqual([
      expect.objectContaining({ action: 'accept', values: { assigned_to: 'dev@x.uz', priority: 'High', due_date: '2026-12-25', project: 'P-0001' } }),
    ])
  })

  it('a duplicate can be marked by typing just the number', async () => {
    const { ui } = await inboxRow()
    button('More actions').click()
    await flushPromises()
    ;[...document.querySelectorAll('[role=option],[role=menuitem]')].find((o) => o.textContent?.includes('Mark as duplicate'))!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await flushPromises()
    ui.prompt!.resolve('12')
    await flushPromises()
    expect(sentActions()).toEqual([expect.objectContaining({ action: 'duplicate', values: { duplicate_of: 'FT-00012' } })])
  })
})

describe('inbox rows', () => {
  it('show the deadline and project, with a button to set them when empty', async () => {
    await bootAs('developer', 'dev@x.uz')
    const router = await testRouter()
    const { useTasks } = await import('@/stores/tasks')
    useTasks().upsert([{ ...request }] as any)
    const TaskRow = (await import('@/components/task/TaskRow.vue')).default
    const { INBOX_COLUMNS } = await import('@/lib/columns')
    expect(INBOX_COLUMNS).toEqual(expect.arrayContaining(['due', 'project']))
    const w = mount(TaskRow, { props: { name: 'FT-00030', columns: new Set(INBOX_COLUMNS) }, global: { plugins: [router] } })
    expect(w.find('button[aria-label="Due date: No date"]').exists()).toBe(true)
    expect(w.find('button[aria-label="Project"]').text()).toContain('No project')
  })
})
