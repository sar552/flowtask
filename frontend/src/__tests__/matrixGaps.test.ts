import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { h } from 'vue'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { bootAs, stubBrowser, testRouter } from './helpers'

// Spec items still open after the first fix round: header avatar (§6), board column totals (§15),
// visibility and parent after creation (§8), completion control on phones (§14), inert error text (§28).
const api = vi.hoisted(() => ({ call: vi.fn(), logout: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), call: api.call, logout: api.logout }))

beforeAll(stubBrowser)
enableAutoUnmount(afterEach)
afterEach(() => {
  api.call.mockReset()
  api.logout.mockReset()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

const button = (label: string) => [...document.querySelectorAll<HTMLElement>('button')].find((b) => b.getAttribute('aria-label') === label)
const option = (text: string) => [...document.querySelectorAll<HTMLElement>('[role=option]')].find((o) => o.textContent?.trim() === text)

describe('header', () => {
  it('shows the user avatar, with Settings and Log out behind it', async () => {
    await bootAs('requester')
    const router = await testRouter()
    const PageHeader = (await import('@/components/layout/PageHeader.vue')).default
    mount(PageHeader, { props: { title: 'My requests' }, global: { plugins: [router] }, attachTo: document.body })
    await flushPromises()
    const trigger = [...document.querySelectorAll<HTMLElement>('button')].find((b) => (b.getAttribute('aria-label') || '').startsWith('Account'))
    expect(trigger).toBeTruthy()
    trigger!.click()
    await flushPromises()
    expect(option('Settings')).toBeTruthy()
    option('Log out')!.click()
    await flushPromises()
    expect(api.logout).toHaveBeenCalledOnce()
  })
})

describe('board column counter', () => {
  it('shows how many tasks the column holds, not how many are loaded', async () => {
    await bootAs('developer')
    const router = await testRouter()
    const card = (i: number) => ({ name: `FT-${i}`, title: `Task ${i}`, status: 'To Do', priority: 'No Priority', task_type: 'General Task', visibility: 'Standard', modified: '2026-12-20 10:00:00' })
    api.call.mockImplementation(async (method: string, args: any) => {
      if (method === 'tasks.board')
        return {
          columns: Object.fromEntries((args.statuses || []).map((s: string) => [s, s === 'To Do' ? { tasks: [1, 2, 3].map(card), has_more: true, total: 75 } : { tasks: [], has_more: false, total: 0 }])),
          users: {},
        }
      return []
    })
    const Board = (await import('@/components/task/Board.vue')).default
    const w = mount(Board, { props: { filters: {} }, global: { plugins: [router] }, attachTo: document.body })
    await flushPromises()
    const header = w.find('[role=listitem][aria-label="To Do"] header')
    expect(header.text()).toContain('75')
    expect(header.text()).not.toContain('3+')
  })
})

describe('task panel: visibility and parent after creation', () => {
  const TASK = { name: 'FT-00090', title: 'Check backups', description: '', status: 'To Do', priority: 'Medium', task_type: 'General Task', visibility: 'Standard', owner: 'dev@x.uz', modified: '2026-12-20 10:00:00', attachments: [], subtasks: [], checklist: [], followers: [], tags: [], users: {} }

  async function mountDetail(level: string, task: Record<string, any>, can: Record<string, any>) {
    await bootAs(level)
    const router = await testRouter()
    await router.push('/all?task=FT-00090')
    api.call.mockImplementation(async (method: string, args: any) => {
      if (method === 'tasks.get_task') return { ...TASK, ...task, can }
      if (method === 'comments.timeline') return { items: [], users: {} }
      if (method === 'tasks.update_task') return { ...TASK, ...task, ...args.values, can, modified: '2026-12-20 10:01:00' }
      return []
    })
    const TaskDetail = (await import('@/components/task/TaskDetail.vue')).default
    const w = mount(TaskDetail, { props: { name: 'FT-00090', mode: 'drawer' }, global: { plugins: [router] }, attachTo: document.body })
    await flushPromises()
    return w
  }
  const updates = () => api.call.mock.calls.filter(([m]) => m === 'tasks.update_task').map(([, a]) => a.values)
  async function pick(label: string) {
    button('More actions')!.click()
    await flushPromises()
    option(label)!.click()
    await flushPromises()
  }

  it('the author makes their own task personal', async () => {
    await mountDetail('developer', {}, { edit: 1, plan: 1, follow: 1, make_personal: true, make_standard: false, actions: [] })
    await pick('Make personal')
    expect(updates()).toContainEqual({ visibility: 'Private' })
  })

  it('a personal task can be shown to the team again', async () => {
    await mountDetail('developer', { visibility: 'Private' }, { edit: 1, plan: 1, follow: 1, make_personal: false, make_standard: true, actions: [] })
    await pick('Show to the team')
    expect(updates()).toContainEqual({ visibility: 'Standard' })
  })

  it('a task is put under a parent by its number, and taken out again', async () => {
    const w = await mountDetail('developer', {}, { edit: 1, plan: 1, follow: 1, actions: [] })
    await pick('Make a subtask of…')
    const { useUI } = await import('@/stores/ui')
    const ui = useUI()
    expect(ui.prompt?.confirmLabel).toBe('Move')
    ui.prompt!.resolve('12')
    await flushPromises()
    expect(updates()).toContainEqual({ parent_task: 'FT-00012' })
    w.unmount()
    document.body.innerHTML = ''
    api.call.mockReset()
    await mountDetail('developer', { parent_task: 'FT-00012', parent: { name: 'FT-00012', title: 'Server room' } }, { edit: 1, plan: 1, follow: 1, actions: [] })
    await pick('Remove from parent')
    expect(updates()).toContainEqual({ parent_task: null })
  })

  it('an employee gets none of these', async () => {
    await mountDetail('requester', { owner: 'emp@x.uz' }, { edit: 1, follow: 1, actions: [] })
    expect(button('More actions')).toBeFalsy()
  })
})

describe('completion control on a row', () => {
  it('Mark as done is not hidden on phones and touch screens', async () => {
    await bootAs('developer')
    const router = await testRouter()
    const { useTasks } = await import('@/stores/tasks')
    useTasks().absorb({ tasks: [{ name: 'FT-00091', title: 'Done soon', status: 'In Progress', priority: 'No Priority', task_type: 'General Task', visibility: 'Standard', modified: '2026-12-20 10:00:00' } as any], has_more: false, users: {} })
    const TaskRow = (await import('@/components/task/TaskRow.vue')).default
    const w = mount(TaskRow, { props: { name: 'FT-00091', columns: new Set(['due']) }, global: { plugins: [router] }, attachTo: document.body })
    const done = w.find('button[aria-label="Mark as done"]')
    expect(done.exists()).toBe(true)
    const cls = done.classes()
    expect(cls).not.toContain('hidden')
    expect(cls).not.toContain('opacity-0')
    expect(cls).toContain('[@media(hover:hover)]:opacity-0')
  })
})

describe('server messages', () => {
  it('are read as text without putting their markup into the page', async () => {
    await bootAs('developer')
    const { call } = await vi.importActual<typeof import('@/lib/api')>('@/lib/api')
    const message = 'Task <img src="x" onerror="window.__pwned=1">FT-1 not found'
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ exc_type: 'DoesNotExistError', _server_messages: JSON.stringify([JSON.stringify({ message })]) }), { status: 404, headers: { 'Content-Type': 'application/json' } })))
    const make = vi.spyOn(document, 'createElement')
    await expect(call('tasks.get_task', { name: 'x' })).rejects.toMatchObject({ message: 'Task FT-1 not found' })
    expect(make).not.toHaveBeenCalled()
  })
})

describe('board layout from the URL', () => {
  // Found in the browser check: /my?layout=board drew the whole-workspace board under "My Tasks".
  // Only All Tasks offers the board switch, so other pages keep their own list whatever the URL says.
  async function openList(view: string, url: string) {
    await bootAs('developer')
    const { createRouter, createMemoryHistory } = await import('vue-router')
    const TaskListView = (await import('@/views/TaskListView.vue')).default
    const router = createRouter({ history: createMemoryHistory(), routes: [
      { path: '/my', component: TaskListView, meta: { view: 'my' } },
      { path: '/tasks', component: TaskListView, meta: { view: 'all' } },
      { path: '/:p(.*)*', component: { render: () => null } },
    ] })
    api.call.mockImplementation(async (method: string) => {
      if (method === 'tasks.board') return { columns: {}, users: {} }
      if (method === 'tasks.list_tasks') return { tasks: [], users: {}, has_more: false }
      return {}
    })
    await router.push(url)
    const { RouterView } = await import('vue-router')
    mount({ render: () => h(RouterView) }, { global: { plugins: [router] }, attachTo: document.body })
    await flushPromises()
    return api.call.mock.calls.map((c) => [c[0], c[1]?.view])
  }

  it('keeps My Tasks a list of my tasks even with layout=board in the URL', async () => {
    const calls = await openList('my', '/my?layout=board')
    expect(calls.find((c) => c[0] === 'tasks.board')).toBeUndefined()
    expect(calls).toContainEqual(['tasks.list_tasks', 'my'])
  })

  it('still opens the board on All Tasks', async () => {
    const calls = await openList('all', '/tasks?layout=board')
    expect(calls.map((c) => c[0])).toContain('tasks.board')
  })

  // The owner, 2026-12-26: "default view shu tursin doim" — All Tasks opens as the board.
  it('opens All Tasks as the board when the URL names no layout', async () => {
    const calls = await openList('all', '/tasks')
    expect(calls.map((c) => c[0])).toContain('tasks.board')
  })

  it('opens the All Tasks list when the URL says layout=list', async () => {
    const calls = await openList('all', '/tasks?layout=list')
    expect(calls.find((c) => c[0] === 'tasks.board')).toBeUndefined()
    expect(calls).toContainEqual(['tasks.list_tasks', 'all'])
  })
})

describe('type scale', () => {
  // §5: page title 22–24 px. Found in the UI sweep: the header title used the 16 px section step.
  it('sets the page title in the 22 px title step on wider screens', async () => {
    await bootAs('developer')
    const router = await testRouter()
    const PageHeader = (await import('@/components/layout/PageHeader.vue')).default
    mount(PageHeader, { props: { title: 'My Tasks' }, global: { plugins: [router] }, attachTo: document.body })
    await flushPromises()
    const h1 = document.querySelector('header h1')!
    expect(h1.className.split(/\s+/)).toContain('sm:text-title')
  })
})

describe('due date groups', () => {
  it('on a Wednesday, puts Friday and Sunday under This Week and Monday under Later', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-23T09:00:00'))
    try {
      await bootAs('developer')
      const router = await testRouter()
      const { useTasks } = await import('@/stores/tasks')
      const row = (name: string, due: string | null) => ({ name, title: name, status: 'To Do', priority: 'No Priority', task_type: 'Bug', visibility: 'Standard', modified: '2026-12-20 10:00:00', due_date: due })
      const rows = [row('FT-00101', '2026-12-22'), row('FT-00102', '2026-12-23'), row('FT-00103', '2026-12-24'), row('FT-00104', '2026-12-25'), row('FT-00105', '2026-12-27'), row('FT-00106', '2026-12-28'), row('FT-00107', null)]
      useTasks().absorb({ tasks: rows as any, has_more: false, users: {} })
      const TaskList = (await import('@/components/task/TaskList.vue')).default
      const w = mount(TaskList, { props: { names: rows.map((r) => r.name), group: 'due', storageKey: 'due-test' }, global: { plugins: [router] }, attachTo: document.body })
      await flushPromises()
      const groups = [...w.element.querySelectorAll('[role=list]')].map((l) => [l.getAttribute('aria-label'), [...l.querySelectorAll('[data-task]')].map((r) => r.getAttribute('data-task'))])
      expect(groups).toEqual([
        ['Overdue', ['FT-00101']],
        ['Today', ['FT-00102']],
        ['Tomorrow', ['FT-00103']],
        ['This Week', ['FT-00104', 'FT-00105']],
        ['Later', ['FT-00106']],
        ['No Due Date', ['FT-00107']],
      ])
    } finally {
      vi.useRealTimers()
    }
  })
})
