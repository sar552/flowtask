import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h, nextTick } from 'vue'
import { bootAs, stubBrowser, testRouter } from './helpers'

// F-40: list columns follow the user to any browser; saved views can be reordered and updated.
// F-46: a saved view stays highlighted whatever order the URL lists its filters in.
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

const prefs = (extra: Record<string, unknown> = {}) => ({ prefs: { theme: 'System', sidebar_collapsed: 0, favorite_projects: [], list_columns: {}, ...extra } })

describe('list columns', () => {
  it('a column choice is saved to the user preferences on the server', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await bootAs('developer', 'dev@x.uz', prefs())
    api.call.mockResolvedValue({})
    const { useColumns } = await import('@/lib/columns')
    let cols: any
    mount(defineComponent({ setup() { cols = useColumns('all'); return () => h('div') } }))
    cols.value = ['type', 'due']
    await nextTick()
    vi.advanceTimersByTime(1000)
    await flushPromises()
    const save = api.call.mock.calls.find(([m]) => m === 'account.save_preferences')
    expect(save?.[1].values.list_columns).toEqual({ all: ['type', 'due'] })
  })

  it('a new browser shows the columns saved on the server', async () => {
    await bootAs('developer', 'dev@x.uz', prefs({ list_columns: { inbox: ['requester', 'priority'] } }))
    const { useColumns } = await import('@/lib/columns')
    let cols: any
    mount(defineComponent({ setup() { cols = useColumns('inbox'); return () => h('div') } }))
    expect(cols.value).toEqual(['requester', 'priority'])
  })
})

const view = (name: string, title: string, sort_order_index: number, query: Record<string, unknown> = {}) => ({ name, title, view_type: 'list', is_favorite: 0, sort_order_index, query: { route: '/tasks', ...query } })

async function mountSidebar(path: string) {
  await bootAs('developer', 'dev@x.uz', prefs())
  const router = await testRouter()
  await router.push(path)
  api.call.mockImplementation(async (method: string) => {
    if (method === 'account.saved_views') return [view('SV-1', 'Bugs', 0, { filters: { task_type: ['Bug'], status: ['To Do'] } }), view('SV-2', 'Urgent', 1, { filters: { priority: ['Urgent'] } })]
    if (method === 'tasks.counts') return {}
    if (method === 'workspace.list_projects') return []
    return {}
  })
  const { useViews } = await import('@/stores/views')
  const views = useViews()
  await views.load()
  const Sidebar = (await import('@/components/layout/Sidebar.vue')).default
  const w = mount(Sidebar, { global: { plugins: [router] }, attachTo: document.body })
  await flushPromises()
  return { w, views, router }
}

function menuOf(w: any, title: string) {
  const li = w.findAll('li').find((l: any) => l.find('a').exists() && l.find('a').text().includes(title))
  return li.find('button[aria-label="View options"]')
}
async function pick(w: any, title: string, label: string) {
  await menuOf(w, title).trigger('click')
  await flushPromises()
  const opt = [...document.querySelectorAll<HTMLElement>('[role=option]')].find((o) => o.textContent?.trim() === label)
  expect(opt, `menu item "${label}"`).toBeTruthy()
  opt!.click()
  await flushPromises()
}

describe('saved views', () => {
  it('Move down swaps a view with the next one and saves both positions', async () => {
    const { w, views } = await mountSidebar('/tasks')
    await pick(w, 'Bugs', 'Move down')
    expect(views.list.map((v) => v.name)).toEqual(['SV-2', 'SV-1'])
    const saves = api.call.mock.calls.filter(([m]) => m === 'account.save_view').map(([, a]) => [a.name, a.values.sort_order_index])
    expect(saves).toEqual(expect.arrayContaining([['SV-2', 0], ['SV-1', 1]]))
  })

  it('a view can take the filters now on screen', async () => {
    const { w } = await mountSidebar('/tasks?task_type=Bug&status=In%20Progress')
    await pick(w, 'Bugs', 'Update with current filters')
    const save = api.call.mock.calls.find(([m]) => m === 'account.save_view')!
    expect(save[1]).toMatchObject({ name: 'SV-1', values: { query: { route: '/tasks', filters: { task_type: ['Bug'], status: ['In Progress'] } } } })
  })

  it('a view updated on the All Tasks board becomes a board view', async () => {
    // no layout in the URL of All Tasks means the board (2026-12-26)
    const { w } = await mountSidebar('/tasks?task_type=Bug&status=In%20Progress')
    await pick(w, 'Bugs', 'Update with current filters')
    const save = api.call.mock.calls.find(([m]) => m === 'account.save_view')!
    expect(save[1].values.view_type).toBe('board')
  })

  it('stays highlighted when the URL lists the same filters in another order', async () => {
    // a list view of All Tasks: the URL says layout=list since the page opens as the board (2026-12-26)
    const { w } = await mountSidebar('/tasks?status=To%20Do&task_type=Bug&layout=list')
    const link = w.findAll('a').find((a: any) => a.text().includes('Bugs'))!
    expect(link.classes()).toContain('bg-hover')
  })
})

describe('a saved view keeps its layout', () => {
  // All Tasks opens as the board by default (2026-12-26), so a view saved as a list must say so.
  it('opens a saved list view of All Tasks as the list, and its board view as the page itself', async () => {
    const { views } = await mountSidebar('/tasks')
    expect(views.link({ ...view('SV-1', 'Bugs', 0), view_type: 'list' } as any).query.layout).toBe('list')
    // the page drops layout=board from its URL (its default), so the link must not carry it or it never highlights
    expect(views.link({ ...view('SV-2', 'Board', 1), view_type: 'board' } as any).query.layout).toBeUndefined()
    expect(views.link({ ...view('SV-4', 'P board', 3, { route: '/projects/P-0001' }), view_type: 'board' } as any).query.layout).toBe('board')
  })

  it('highlights a board view of All Tasks on the board', async () => {
    const { w, views } = await mountSidebar('/tasks?task_type=Bug&status=To%20Do')
    views.list[0].view_type = 'board'
    await flushPromises()
    const link = w.findAll('a').find((a: any) => a.text().includes('Bugs'))!
    expect(link.classes()).toContain('bg-hover')
  })

  it('adds no layout to a list view of a page that is a list anyway', async () => {
    // My Tasks drops layout=list from its URL (its default), so the link must not carry it or it never highlights
    const { views } = await mountSidebar('/tasks')
    expect(views.link({ ...view('SV-3', 'Mine', 2, { route: '/my' }), view_type: 'list' } as any).query.layout).toBeUndefined()
  })
})
