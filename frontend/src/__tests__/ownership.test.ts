import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { bootAs, stubBrowser, testRouter } from './helpers'

// A task given to someone is theirs (decided 2026-12-21): only the assignee accepts it and moves it
// through its statuses; whoever gave it and managers plan and may cancel it; other developers read
// and comment. The server refuses the rest; the screens offer only what each person may do.
const api = vi.hoisted(() => ({ call: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), call: api.call }))

beforeAll(stubBrowser)
enableAutoUnmount(afterEach)
afterEach(() => {
  api.call.mockReset()
  document.body.innerHTML = ''
})

const GIVER = { can_write: true, can_work: false }
const OTHER = { can_write: false, can_work: false }
const task = (name: string, status: string, rights: Record<string, boolean>, extra: Record<string, unknown> = {}) => ({
  name,
  title: 'Fix the price report',
  status,
  priority: 'Medium',
  task_type: 'General Task',
  visibility: 'Standard',
  modified: '2026-12-21 10:00:00',
  creation: '2026-12-21 09:00:00',
  owner: 'giver@x.uz',
  requested_by: 'giver@x.uz',
  assigned_to: 'madiyor@x.uz',
  assigned_by: 'giver@x.uz',
  tags: [],
  ...rights,
  ...extra,
})
const users = { 'madiyor@x.uz': { name: 'madiyor@x.uz', full_name: 'Madiyorbek', image: null } }

async function mountRow(row: Record<string, unknown>) {
  await bootAs('developer', 'dev@x.uz')
  const router = await testRouter()
  const { useTasks } = await import('@/stores/tasks')
  useTasks().upsert([row] as any, users as any)
  const TaskRow = (await import('@/components/task/TaskRow.vue')).default
  const w = mount(TaskRow, {
    props: { name: row.name as string, columns: new Set(['due', 'priority', 'assignee', 'project']) },
    global: { plugins: [router] },
    attachTo: document.body,
  })
  await flushPromises()
  return w
}

async function mountDetail(detail: Record<string, unknown>) {
  await bootAs('developer', 'dev@x.uz')
  const router = await testRouter()
  await router.push(`/all?task=${detail.name}`)
  api.call.mockImplementation(async (method: string) => {
    if (method === 'tasks.get_task') return { description: '', attachments: [], subtasks: [], checklist: [], followers: [], users, ...detail }
    if (method === 'comments.timeline') return { items: [], users: {} }
    return []
  })
  const TaskDetail = (await import('@/components/task/TaskDetail.vue')).default
  const w = mount(TaskDetail, { props: { name: detail.name as string, mode: 'drawer' }, global: { plugins: [router] }, attachTo: document.body })
  await flushPromises()
  return w
}

const statusOptions = async (w: any) => {
  const StatusPicker = (await import('@/components/task/StatusPicker.vue')).default
  const picker = w.findComponent(StatusPicker)
  return { picker, disabled: picker.props('disabled'), exclude: picker.props('exclude') || [] }
}

describe('statuses a person may pick', () => {
  it('the assignee has every move; the giver only cancels or takes a cancellation back; others none', async () => {
    const { statusChoices, STAFF_TRANSITIONS } = await import('@/lib/meta')
    expect(statusChoices({ status: 'To Do', can_work: true, can_write: true })).toEqual(STAFF_TRANSITIONS['To Do'])
    expect(statusChoices({ status: 'To Do', ...GIVER })).toEqual(['Cancelled'])
    expect(statusChoices({ status: 'Cancelled', ...GIVER })).toEqual(['Inbox', 'To Do'])
    expect(statusChoices({ status: 'Done', ...GIVER })).toEqual([])
    expect(statusChoices({ status: 'To Do', ...OTHER })).toEqual([])
    // a row without the flags (never from the server) leaves the decision to the server
    expect(statusChoices({ status: 'Waiting' })).toEqual(STAFF_TRANSITIONS.Waiting)
  })
})

describe('a list row of a task given to Madiyorbek', () => {
  it('the giver: no "Mark as done", the status menu offers only Cancelled, planning stays', async () => {
    const w = await mountRow(task('FT-00101', 'To Do', GIVER))
    expect(w.find('button[aria-label="Mark as done"]').exists()).toBe(false)
    const { disabled, exclude } = await statusOptions(w)
    expect(disabled).toBe(false)
    expect(exclude).toEqual(['Inbox', 'In Progress', 'Waiting', 'In Review', 'Done'])
    const PriorityPicker = (await import('@/components/task/PriorityPicker.vue')).default
    const AssigneePicker = (await import('@/components/task/AssigneePicker.vue')).default
    expect(w.findComponent(PriorityPicker).props('disabled')).toBe(false)
    expect(w.findComponent(AssigneePicker).props('disabled')).toBe(false)
  })

  it('another developer: nothing to change or complete', async () => {
    const w = await mountRow(task('FT-00102', 'In Progress', OTHER))
    expect(w.find('button[aria-label="Mark as done"]').exists()).toBe(false)
    expect((await statusOptions(w)).disabled).toBe(true)
    const PriorityPicker = (await import('@/components/task/PriorityPicker.vue')).default
    const AssigneePicker = (await import('@/components/task/AssigneePicker.vue')).default
    const DuePicker = (await import('@/components/task/DuePicker.vue')).default
    const ProjectPicker = (await import('@/components/task/ProjectPicker.vue')).default
    expect(w.findComponent(PriorityPicker).props('disabled')).toBe(true)
    expect(w.findComponent(AssigneePicker).props('disabled')).toBe(true)
    expect(w.findComponent(DuePicker).props('disabled')).toBe(true)
    expect(w.findComponent(ProjectPicker).props('disabled')).toBe(true)
  })

  it('the assignee keeps "Mark as done"', async () => {
    const w = await mountRow(task('FT-00103', 'To Do', { can_write: true, can_work: true }))
    expect(w.find('button[aria-label="Mark as done"]').exists()).toBe(true)
  })

  it('in the Inbox the giver sees no Take / Accept, only duplicate and reject in the menu', async () => {
    const w = await mountRow(task('FT-00104', 'Inbox', GIVER))
    expect(w.find('button[title="Accept and assign to me"]').exists()).toBe(false)
    expect(w.find('button[title="Accept…"]').exists()).toBe(false)
    await w.find('button[aria-label="More actions"]').trigger('click')
    await flushPromises()
    const labels = [...document.querySelectorAll('[role=option],[role=menuitem]')].map((o) => o.textContent?.trim())
    expect(labels).toEqual(['Mark as duplicate', 'Reject'])
  })

  it('in the Inbox another developer gets no triage buttons at all', async () => {
    const w = await mountRow(task('FT-00105', 'Inbox', OTHER))
    expect(w.find('button[aria-label="More actions"]').exists()).toBe(false)
    expect(w.find('button[title="Accept and assign to me"]').exists()).toBe(false)
  })
})

describe('the task panel says whose work it is', () => {
  it('the giver: whom the status belongs to, and only Cancelled in the status menu', async () => {
    const w = await mountDetail(task('FT-00106', 'To Do', GIVER, { can: { edit: true, plan: true, work: false, comment: true, internal: true, follow: true, track_time: true, actions: ['duplicate', 'reject'] } }))
    expect(w.text()).toContain('Only Madiyorbek can change the status of this task')
    expect(w.text()).not.toContain('Complete')
    expect((await statusOptions(w)).exclude).toEqual(['Inbox', 'In Progress', 'Waiting', 'In Review', 'Done'])
  })

  it('another developer: assigned to Madiyorbek, may read and comment', async () => {
    const w = await mountDetail(task('FT-00107', 'In Progress', OTHER, { can: { edit: false, plan: false, work: false, comment: true, internal: true, follow: false, track_time: true, actions: [] } }))
    expect(w.text()).toContain('This task is assigned to Madiyorbek. You can read it and comment.')
  })

  it('the assignee sees no such note', async () => {
    const w = await mountDetail(task('FT-00108', 'To Do', { can_write: true, can_work: true }, { assigned_to: 'dev@x.uz', can: { edit: true, plan: true, work: true, comment: true, internal: true, follow: true, track_time: true, actions: ['request_info', 'complete'] } }))
    expect(w.text()).not.toContain('can change the status of this task')
    expect(w.text()).not.toContain('You can read it and comment')
    expect(w.text()).toContain('Complete')
  })
})

describe('the board', () => {
  it("another person's card cannot be moved to another column, and says why", async () => {
    await bootAs('developer', 'dev@x.uz')
    const router = await testRouter()
    const row = task('FT-00109', 'To Do', GIVER)
    api.call.mockImplementation(async (method: string, args: any) => {
      if (method === 'tasks.board')
        return { columns: Object.fromEntries((args?.statuses || []).map((s: string) => [s, { tasks: s === 'To Do' ? [{ ...row }] : [], has_more: false }])), users }
      return []
    })
    const Board = (await import('@/components/task/Board.vue')).default
    const w = mount(Board, { props: { filters: {} }, global: { plugins: [router] }, attachTo: document.body })
    await flushPromises()
    expect(w.find('[data-card="FT-00109"]').attributes('data-locked')).toBeDefined()
    await w.find('[data-card="FT-00109"]').trigger('keydown', { key: 'ArrowRight', shiftKey: true })
    await flushPromises()
    expect(api.call.mock.calls.filter(([m]) => m === 'tasks.move_task')).toHaveLength(0)
    const { useUI } = await import('@/stores/ui')
    expect(useUI().toasts.map((t) => t.text).join(' ')).toContain('Only Madiyorbek can change the status of this task')
  })
})
