import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { bootAs, stubBrowser, testRouter } from './helpers'

// F-38: the notification panel pages past the first 40, and takes and gives back keyboard focus.
const api = vi.hoisted(() => ({ call: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), call: api.call }))

beforeAll(stubBrowser)
enableAutoUnmount(afterEach)
afterEach(() => {
  api.call.mockReset()
  document.body.innerHTML = ''
})

const note = (i: number) => ({ name: `N-${i}`, subject: `Note ${i}`, read: 1, document_name: 'FT-00001', from_user: 'dev@x.uz', creation: '2026-12-20 10:00:00' })

async function openPanel() {
  await bootAs('developer')
  const router = await testRouter()
  api.call.mockImplementation(async (method: string, args: any) => {
    if (method === 'account.notifications') {
      const start = args?.start || 0
      const all = Array.from({ length: 45 }, (_, i) => note(i))
      return { items: all.slice(start, start + (args?.limit || 40)), has_more: start + (args?.limit || 40) < all.length, users: {}, unread: 0 }
    }
    return 0
  })
  const opener = document.createElement('button')
  opener.textContent = 'bell'
  document.body.appendChild(opener)
  opener.focus()
  const { useUI } = await import('@/stores/ui')
  const ui = useUI()
  const Panel = (await import('@/components/layout/NotificationPanel.vue')).default
  const w = mount(Panel, { global: { plugins: [router] }, attachTo: document.body })
  ui.notifications = true
  await flushPromises()
  return { w, ui, opener }
}

describe('notification panel', () => {
  it('shows the older notifications after the first 40', async () => {
    await openPanel()
    expect(document.querySelectorAll('[role=dialog] li[data-note]')).toHaveLength(40)
    const more = [...document.querySelectorAll<HTMLButtonElement>('[role=dialog] button')].find((b) => b.textContent?.includes('Show more'))
    expect(more).toBeTruthy()
    more!.click()
    await flushPromises()
    expect(api.call.mock.calls.some(([m, a]) => m === 'account.notifications' && a?.start === 40)).toBe(true)
    expect(document.querySelectorAll('[role=dialog] li[data-note]')).toHaveLength(45)
    expect([...document.querySelectorAll('[role=dialog] button')].some((b) => b.textContent?.includes('Show more'))).toBe(false)
  })

  it('moves focus into the panel and back to the bell when it closes', async () => {
    const { ui, opener } = await openPanel()
    const dialog = document.querySelector('[role=dialog]')!
    expect(dialog.contains(document.activeElement)).toBe(true)
    ui.notifications = false
    await flushPromises()
    expect(document.activeElement).toBe(opener)
  })
})
