import { beforeAll, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { useShortcuts } from '@/lib/shortcuts'

function setBoot(level: string) {
  document.getElementById('flowtask-boot')?.remove()
  const el = document.createElement('script')
  el.id = 'flowtask-boot'
  el.type = 'application/json'
  el.textContent = JSON.stringify({
    user: { name: 'u@x.uz', full_name: 'Test User', image: null, email: 'u@x.uz', level, desk: 0 },
    lang: 'en',
    messages: {},
    prefs: { theme: 'System', sidebar_collapsed: 0 },
    settings: { workspace_name: 'Workspace', requester_can_cancel: 1, send_email_notifications: 0 },
    task_types: [],
    timezone: 'Asia/Tashkent',
    server_now: '2026-12-20 12:00:00',
    csrf_token: 'x',
    site_name: 'test',
    socketio_port: null,
    dev_server: 0,
  })
  document.body.appendChild(el)
}

beforeAll(() => {
  window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }) as any
})

async function mountSidebar(level: string) {
  vi.resetModules()
  setBoot(level)
  const { loadBoot } = await import('@/lib/boot')
  await loadBoot()
  const Sidebar = (await import('@/components/layout/Sidebar.vue')).default
  setActivePinia(createPinia())
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:p(.*)*', component: { render: () => null } }] })
  await router.push('/')
  return mount(Sidebar, { global: { plugins: [router], stubs: { teleport: true, ProjectDialog: true } } })
}

describe('sidebar by role', () => {
  it('an employee sees only their requests and activity', async () => {
    const text = (await mountSidebar('requester')).text()
    expect(text).toContain('My Requests')
    for (const hidden of ['Inbox', 'My Tasks', 'Reports', 'Calendar', 'Personal', 'Projects']) expect(text).not.toContain(hidden)
  })

  it('a developer gets the full workspace', async () => {
    const text = (await mountSidebar('developer')).text()
    for (const shown of ['Inbox', 'My Tasks', 'Today', 'Upcoming', 'Overdue', 'All Tasks', 'Calendar', 'Reports', 'Personal'])
      expect(text).toContain(shown)
  })
})

describe('keyboard shortcuts', () => {
  it('plain keys never fire while typing, Escape and mod keys do', async () => {
    const hits: string[] = []
    const Comp = defineComponent({
      setup() {
        useShortcuts({ c: () => void hits.push('c'), escape: () => void hits.push('esc'), 'mod+k': () => void hits.push('k') })
        return () => h('input', { id: 'field' })
      },
    })
    const w = mount(Comp, { attachTo: document.body })
    const input = w.find('#field').element as HTMLInputElement
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true }))
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }))
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'c' }))
    expect(hits).toEqual(['esc', 'k', 'c'])
    w.unmount()
  })
})
