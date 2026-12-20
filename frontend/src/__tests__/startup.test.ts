import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { bootAs, stubBrowser } from './helpers'

// A-21: the first screen's data comes with the page; the board loads in one request.
const api = vi.hoisted(() => ({ call: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), call: api.call }))

beforeAll(stubBrowser)
enableAutoUnmount(afterEach)
afterEach(() => {
  api.call.mockReset()
  document.body.innerHTML = ''
  localStorage.clear()
})

const STARTUP = ['tasks.counts', 'account.saved_views', 'account.unread_count', 'workspace.list_projects', 'time.get_timer']
const calls = (method: string) => api.call.mock.calls.filter(([m]) => m === method)

async function shell(extra: Record<string, unknown>) {
  await bootAs('developer', 'dev@x.uz', extra)
  api.call.mockImplementation(async (method: string) => {
    if (method === 'tasks.counts') return { inbox: 1 }
    if (method === 'account.unread_count') return 0
    if (method === 'time.get_timer') return { entry: null, review: [] }
    return []
  })
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:p(.*)*', component: defineComponent({ render: () => h('div') }) }] })
  await router.push('/inbox')
  const AppShell = (await import('@/components/layout/AppShell.vue')).default
  mount(AppShell, {
    global: { plugins: [router], stubs: { Sidebar: true, MobileNav: true, TaskDrawer: true, QuickCreate: true, CommandPalette: true, ShortcutHelp: true, NotificationPanel: true, PromptDialog: true, ImageViewer: true } },
    attachTo: document.body,
  })
  await flushPromises()
}

describe('startup', () => {
  it('opens without the five first-screen requests when the page brought the data', async () => {
    await shell({
      start: {
        counts: { inbox: 3, my: 2 },
        views: [{ name: 'V1', title: 'Mine', route: '/all', query: '{}', is_favorite: 1 }],
        unread: 4,
        projects: [{ name: 'P1', project_name: 'Website', color: '#2563EB', archived: 0 }],
        timer: { entry: { name: 'TE-9', task: 'FT-00070', task_title: 'Deploy', started_at: '2026-12-20 11:00:00' }, review: [] },
      },
    })
    for (const m of STARTUP) expect(calls(m), m).toHaveLength(0)
    const { useCounts } = await import('@/stores/counts')
    const { useViews } = await import('@/stores/views')
    const { useNotifications } = await import('@/stores/notifications')
    const { useProjects } = await import('@/stores/projects')
    const { useTimer } = await import('@/stores/timer')
    expect(useCounts().c).toEqual({ inbox: 3, my: 2 })
    expect(useViews().list.map((v) => v.name)).toEqual(['V1'])
    expect(useNotifications().unread).toBe(4)
    expect(useProjects().loaded).toBe(true)
    expect(useProjects().list.map((p) => p.name)).toEqual(['P1'])
    expect(useTimer().entry?.task).toBe('FT-00070')
  })

  it('asks for whatever the page did not bring', async () => {
    await shell({ start: { counts: { inbox: 1 } } })
    expect(calls('tasks.counts')).toHaveLength(0)
    for (const m of STARTUP.slice(1)) expect(calls(m).length, m).toBeGreaterThan(0)
  })
})

describe('board', () => {
  it('loads every column in one request', async () => {
    await bootAs('developer')
    const { testRouter } = await import('./helpers')
    const router = await testRouter()
    api.call.mockImplementation(async (method: string) => {
      if (method === 'tasks.board')
        return { columns: { 'To Do': { tasks: [{ name: 'FT-00080', title: 'Card', status: 'To Do', priority: 'No Priority', task_type: 'Bug', visibility: 'Company', modified: '2026-12-20 10:00:00' }], has_more: false } }, users: {} }
      return []
    })
    const Board = (await import('@/components/task/Board.vue')).default
    const w = mount(Board, { props: { filters: {} }, global: { plugins: [router] }, attachTo: document.body })
    await flushPromises()
    expect(calls('tasks.board')).toHaveLength(1)
    expect(calls('tasks.list_tasks')).toHaveLength(0)
    expect(w.find('[data-card="FT-00080"]').exists()).toBe(true)
  })
})
