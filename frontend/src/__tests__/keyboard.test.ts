import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { bootAs, stubBrowser } from './helpers'

// F-22, F-24, F-26: keyboard behaviour of the whole app shell.
const api = vi.hoisted(() => ({ call: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), call: api.call }))

beforeAll(stubBrowser)
enableAutoUnmount(afterEach)
afterEach(() => {
  api.call.mockReset()
  document.body.innerHTML = ''
  localStorage.clear()
})

const withSearch = defineComponent({ render: () => h('div', [h('input', { 'data-page-search': '', id: 'page-search' })]) })
const plain = defineComponent({ render: () => h('div', 'Calendar') })

async function shell() {
  await bootAs('developer')
  api.call.mockImplementation(async (method: string) => {
    if (method === 'tasks.counts') return {}
    if (method === 'account.unread_count') return 0
    return []
  })
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/calendar', component: plain },
      { path: '/all', component: withSearch },
      { path: '/:p(.*)*', component: plain },
    ],
  })
  await router.push('/calendar')
  const AppShell = (await import('@/components/layout/AppShell.vue')).default
  const w = mount(AppShell, {
    global: { plugins: [router], stubs: { Sidebar: true, MobileNav: true, TaskDrawer: true, QuickCreate: true, CommandPalette: true, ShortcutHelp: true, NotificationPanel: true, PromptDialog: true, ImageViewer: true } },
    attachTo: document.body,
  })
  await flushPromises()
  const { useUI } = await import('@/stores/ui')
  return { w, router, ui: useUI() }
}

const press = (key: string, init: KeyboardEventInit = {}) => window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }))

describe('app shortcuts', () => {
  it('"/" opens search on a page that has no search box of its own', async () => {
    const { ui } = await shell()
    press('/')
    expect(ui.palette).toBe(true)
  })

  it('"/" goes to the page\'s own search box where there is one', async () => {
    const { router, ui } = await shell()
    await router.push('/all')
    await flushPromises()
    press('/')
    expect(document.activeElement?.id).toBe('page-search')
    expect(ui.palette).toBe(false)
  })

  it('Ctrl+K does not open search over an open dialog', async () => {
    const { ui } = await shell()
    ui.quickCreate.open = true
    press('k', { ctrlKey: true })
    expect(ui.palette).toBe(false)
  })

  it('Ctrl+K still closes search when it is open', async () => {
    const { ui } = await shell()
    ui.palette = true
    press('k', { ctrlKey: true })
    expect(ui.palette).toBe(false)
  })
})

describe('task drawer focus', () => {
  it('moves focus into the drawer and gives it back to the row on close', async () => {
    await bootAs('developer')
    api.call.mockImplementation(async (method: string) => {
      if (method === 'tasks.get_task') return { name: 'FT-00050', title: 'Printer', status: 'To Do', priority: 'No Priority', task_type: 'Bug', visibility: 'Company', modified: '2026-12-20 10:00:00', users: {}, can: {} }
      return []
    })
    const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:p(.*)*', component: plain }] })
    await router.push('/all')
    const row = document.createElement('button')
    row.textContent = 'FT-00050 Printer'
    document.body.appendChild(row)
    row.focus()
    const TaskDrawer = (await import('@/components/task/TaskDrawer.vue')).default
    mount(TaskDrawer, { global: { plugins: [router], stubs: { TaskDetail: defineComponent({ setup: (_, { expose }) => (expose({ close: () => undefined }), () => h('h2', 'Printer')) }) } }, attachTo: document.body })
    await router.push('/all?task=FT-00050')
    await flushPromises()
    await nextTick()
    const drawer = document.querySelector('aside')
    expect(drawer).toBeTruthy()
    expect(drawer!.contains(document.activeElement)).toBe(true)
    await router.push('/all')
    await flushPromises()
    await nextTick()
    expect(document.activeElement).toBe(row)
  })
})
