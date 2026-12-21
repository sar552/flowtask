import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { bootAs, testRouter } from './helpers'

// A worker (FlowTask Worker, decided 2026-12-21) does the tasks given to them like a developer
// but sees only their own tasks: no Inbox, no Reports, no workspace settings, no new projects.

const api = vi.hoisted(() => ({ call: vi.fn() }))
vi.mock('@/lib/api', async (orig) => ({ ...(await orig<any>()), call: api.call }))

beforeAll(() => {
  window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }) as any
})
beforeEach(() => api.call.mockReset().mockResolvedValue([]))

async function sidebar(level: string) {
  await bootAs(level)
  const router = await testRouter()
  const Sidebar = (await import('@/components/layout/Sidebar.vue')).default
  return mount(Sidebar, { global: { plugins: [router], stubs: { teleport: true, ProjectDialog: true } } })
}

describe('a worker', () => {
  it('works from their own task pages, without Inbox or Reports', async () => {
    const w = await sidebar('worker')
    const text = w.text()
    for (const shown of ['New Task', 'My Tasks', 'Today', 'Upcoming', 'Overdue', 'All Tasks', 'Calendar', 'Personal', 'My Requests', 'Time'])
      expect(text).toContain(shown)
    // no projects of their own yet: no empty Projects heading, and never a New project button
    for (const hidden of ['Inbox', 'Reports', 'Projects']) expect(text).not.toContain(hidden)
    expect(w.find('[aria-label="New project"]').exists()).toBe(false)
  })

  it('sees the projects they are a member of, without a New project button', async () => {
    const w = await sidebar('worker')
    const { useProjects } = await import('@/stores/projects')
    useProjects().seed([{ name: 'P-1', project_name: 'Glass line', color: '#5B5BD6', icon: 'folder', progress: { open: 2 } }] as any)
    await flushPromises()
    expect(w.text()).toContain('Projects')
    expect(w.text()).toContain('Glass line')
    expect(w.find('[aria-label="New project"]').exists()).toBe(false)
  })

  it('is sent to My Tasks, and away from the developers-only pages', async () => {
    await bootAs('worker')
    const { router } = await import('@/router')
    await router.push('/')
    expect(router.currentRoute.value.path).toBe('/my')
    for (const page of ['/inbox', '/reports']) {
      await router.push(page)
      expect(router.currentRoute.value.path).toBe('/my')
    }
    for (const page of ['/today', '/tasks', '/calendar', '/time', '/projects']) {
      await router.push(page)
      expect(router.currentRoute.value.path).toBe(page)
    }
  })

  it('an employee who only asks is still kept to their requests', async () => {
    await bootAs('requester')
    const { router } = await import('@/router')
    await router.push('/my')
    expect(router.currentRoute.value.path).toBe('/requests')
  })

  it('creates tasks with an assignee, not the request form', async () => {
    await bootAs('worker', 'wrk@x.uz')
    const router = await testRouter()
    const QuickCreate = (await import('@/components/task/QuickCreate.vue')).default
    const w = mount(QuickCreate, { attachTo: document.body, global: { plugins: [router], stubs: { teleport: true } } })
    const { useUI } = await import('@/stores/ui')
    useUI().openCreate()
    await flushPromises()
    expect(w.find('[role="dialog"]').attributes('aria-label')).toBe('New task')
    expect(w.text()).toContain('Test User') // the assignee button starts with the worker themselves
    w.unmount()
  })

  it('has My Tasks and Today on the phone tab bar', async () => {
    await bootAs('worker')
    const router = await testRouter()
    const MobileNav = (await import('@/components/layout/MobileNav.vue')).default
    const text = mount(MobileNav, { global: { plugins: [router] } }).text()
    expect(text).toContain('My Tasks')
    expect(text).toContain('Today')
    expect(text).not.toContain('Inbox')
  })

  it('loads projects and the timer at start like a developer', async () => {
    await bootAs('worker')
    const { useSession } = await import('@/stores/session')
    const s = useSession()
    expect(s.isStaff).toBe(false)
    expect(s.doesWork).toBe(true)
    const { useProjects } = await import('@/stores/projects')
    api.call.mockResolvedValue([])
    await useProjects().load()
    expect(api.call.mock.calls.some((c) => c[0] === 'workspace.list_projects')).toBe(true)
  })
})

describe('internal notes tab', () => {
  async function timeline(level: string, internal: boolean) {
    await bootAs(level)
    api.call.mockResolvedValue({ items: [], users: {} })
    const Timeline = (await import('@/components/task/Timeline.vue')).default
    return mount(Timeline, { props: { task: 'FT-00009', internal }, attachTo: document.body })
  }

  it('follows the task, not the role', async () => {
    expect((await timeline('worker', true)).text()).toContain('Internal notes')
    expect((await timeline('worker', false)).text()).not.toContain('Internal notes')
    expect((await timeline('developer', true)).text()).toContain('Internal notes')
  })
})
