import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { bootAs, stubBrowser, testRouter } from './helpers'

// Only the server calls are faked; views, components and stores are the real ones.
const api = vi.hoisted(() => ({ call: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), call: api.call }))

beforeAll(stubBrowser)
enableAutoUnmount(afterEach)
afterEach(() => {
  api.call.mockReset()
  document.body.innerHTML = ''
  localStorage.clear()
})

const offline = async () => {
  const { ApiError } = await import('@/lib/api')
  return new ApiError('No connection to the server')
}
const EMPTY_PAGE = { tasks: [], users: {}, has_more: false }

/**
 * Mounts a screen while `failing` methods reject, checks it says so with a retry instead of
 * pretending there is nothing, then lets the server answer and presses "Try again".
 */
async function failsThenRetries(opts: {
  level?: string
  load: () => Promise<any>
  props?: Record<string, unknown>
  route?: string
  failing: string[]
  answers?: Record<string, unknown>
  misleading: string
  open?: (w: any) => Promise<void> | void
}) {
  await bootAs(opts.level || 'developer', opts.level === 'requester' ? 'emp@x.uz' : 'dev@x.uz')
  const router = await testRouter()
  if (opts.route) await router.push(opts.route)
  const err = await offline()
  let down = true
  api.call.mockImplementation(async (method: string) => {
    if (down && opts.failing.includes(method)) throw err
    if (opts.answers && method in opts.answers) return opts.answers[method]
    return EMPTY_PAGE
  })
  const View = (await opts.load()).default
  const w = mount(View, { props: opts.props, global: { plugins: [router] }, attachTo: document.body })
  await flushPromises()
  await opts.open?.(w)
  await flushPromises()
  const page = () => [...document.body.children].filter((e) => e.tagName !== 'SCRIPT').map((e) => e.textContent).join(' ')
  expect(page()).toContain('Could not load this')
  expect(page()).toContain('No connection to the server')
  expect(page()).not.toContain(opts.misleading)

  down = false
  const before = api.call.mock.calls.length
  const retry = [...document.querySelectorAll('[role=alert] button')].find((b) => b.textContent?.includes('Try again')) as HTMLButtonElement
  expect(retry).toBeTruthy()
  retry.click()
  await flushPromises()
  expect(api.call.mock.calls.length).toBeGreaterThan(before)
  expect(page()).not.toContain('Could not load this')
  return w
}

describe('a failed load says so and offers a retry', () => {
  it('employee home', async () => {
    await failsThenRetries({ level: 'requester', load: () => import('@/views/RequestsHome.vue'), failing: ['tasks.list_tasks'], misleading: 'No requests yet.' })
  })

  it('employee home: the "waiting for your response" box', async () => {
    await failsThenRetries({ level: 'requester', load: () => import('@/views/RequestsHome.vue'), failing: ['tasks.requests_waiting'], misleading: 'zzz' })
  })

  it('Today', async () => {
    await failsThenRetries({ load: () => import('@/views/TodayView.vue'), failing: ['tasks.list_tasks'], misleading: 'Nothing planned for today.' })
  })

  it('Time', async () => {
    await failsThenRetries({ load: () => import('@/views/TimeView.vue'), failing: ['time.entries'], answers: { 'time.entries': [] }, misleading: 'No time tracked this week.' })
  })

  it('Reports', async () => {
    await failsThenRetries({ level: 'manager', load: () => import('@/views/ReportsView.vue'),
      failing: ['reports.summary'],
      answers: {
        'reports.summary': {
          range: { start: '2026-12-14', end: '2026-12-20' }, open: 0, completed: 0, overdue: 0, unassigned: 0, avg_completion_hours: null,
          tracked_minutes: 0, tracked_by_user: {}, by_priority: {}, by_project: [], by_developer: [], per_day: [], by_department: [], users: {},
        },
      },
      misleading: 'zzz',
    })
  })

  it('Calendar', async () => {
    await failsThenRetries({ load: () => import('@/views/CalendarView.vue'), failing: ['tasks.calendar'], misleading: 'zzz' })
  })

  it('Projects', async () => {
    await failsThenRetries({ load: () => import('@/views/ProjectsView.vue'), failing: ['workspace.list_projects'], answers: { 'workspace.list_projects': [] }, misleading: 'No projects yet.' })
  })

  it('a project', async () => {
    await failsThenRetries({
      load: () => import('@/views/ProjectView.vue'),
      route: '/projects/P-0001',
      failing: ['tasks.list_tasks'],
      answers: { 'workspace.list_projects': [{ name: 'P-0001', project_name: 'Website', color: '#5B5BD6', members: [], progress: { total: 0, done: 0, open: 0 } }] },
      misleading: 'No tasks in this project yet.',
      open: async () => {
        const { useProjects } = await import('@/stores/projects')
        await useProjects().load()
      },
    })
  })

  it('board', async () => {
    await failsThenRetries({ load: () => import('@/components/task/Board.vue'), props: { filters: {} }, failing: ['tasks.board'], answers: { 'tasks.board': { columns: {}, users: {} } }, misleading: 'zzz' })
  })

  it('notifications panel', async () => {
    await failsThenRetries({
      load: () => import('@/components/layout/NotificationPanel.vue'),
      failing: ['account.notifications'],
      answers: { 'account.notifications': { items: [], users: {}, unread: 0 }, 'account.unread_count': 0 },
      misleading: 'No notifications yet.',
      open: async () => {
        const { useUI } = await import('@/stores/ui')
        useUI().notifications = true
      },
    })
  })

  it('task panel: a dropped connection is not "Task not found"', async () => {
    await failsThenRetries({
      load: () => import('@/components/task/TaskDetail.vue'),
      props: { name: 'FT-00009', mode: 'drawer' },
      failing: ['tasks.get_task'],
      answers: { 'tasks.get_task': { name: 'FT-00009', title: 'Printer', status: 'To Do', priority: 'Medium', task_type: 'General Task', visibility: 'Company', modified: '2026-12-20 10:00:00', attachments: [], subtasks: [], checklist: [], followers: [], tags: [], can: { edit: 1 }, users: {} }, 'comments.timeline': { items: [], users: {} } },
      misleading: 'Task not found',
    })
  })
})

describe('a task that really is gone still says so', () => {
  it('shows "Task not found" for a missing task, without a retry', async () => {
    await bootAs('developer')
    const router = await testRouter()
    const { ApiError } = await import('@/lib/api')
    api.call.mockRejectedValue(new ApiError('FlowTask Task FT-00404 not found', 'DoesNotExistError', 404))
    const TaskDetail = (await import('@/components/task/TaskDetail.vue')).default
    mount(TaskDetail, { props: { name: 'FT-00404', mode: 'drawer' }, global: { plugins: [router] }, attachTo: document.body })
    await flushPromises()
    expect(document.body.textContent).toContain('Task not found')
    expect(document.body.textContent).not.toContain('Try again')
  })
})
