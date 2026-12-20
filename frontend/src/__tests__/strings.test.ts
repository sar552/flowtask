import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { bootAs, stubBrowser, testRouter } from './helpers'

// F-29: no raw ISO dates on screen, and no sentence glued together from separately translated pieces.
const api = vi.hoisted(() => ({ call: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), call: api.call }))

beforeAll(stubBrowser)
enableAutoUnmount(afterEach)
afterEach(() => {
  api.call.mockReset()
  document.body.innerHTML = ''
  localStorage.clear()
})

describe('readable strings', () => {
  it('Quick Create shows the due date as a date, not 2026-12-21', async () => {
    await bootAs('developer')
    api.call.mockResolvedValue([])
    const router = await testRouter()
    const QuickCreate = (await import('@/components/task/QuickCreate.vue')).default
    mount(QuickCreate, { attachTo: document.body, global: { plugins: [router], stubs: { teleport: true } } })
    const { useUI } = await import('@/stores/ui')
    useUI().openCreate({ due_date: '2026-12-21' })
    await flushPromises()
    await nextTick()
    const text = [...document.body.children].filter((e) => e.tagName !== 'SCRIPT').map((e) => e.textContent).join(' ')
    const { formatDay } = await import('@/lib/dates')
    expect(text).not.toContain('2026-12-21')
    expect(text).toContain(formatDay('2026-12-21'))
  })

  it('time spent is one translatable sentence', async () => {
    await bootAs('developer')
    ;(await import('@/lib/i18n')).setMessages({ 'Spent {0} of {1}': '{1} dan {0} sarflandi' })
    api.call.mockResolvedValue([])
    const TimeTracker = (await import('@/components/task/TimeTracker.vue')).default
    const w = mount(TimeTracker, { props: { task: { name: 'FT-00060', actual_minutes: 90, estimated_minutes: 120 } as any } })
    expect(w.text()).toContain('2h dan 1h 30m sarflandi')
  })

  it('theme commands are whole translated phrases', async () => {
    await bootAs('developer')
    ;(await import('@/lib/i18n')).setMessages({ 'Switch to dark theme': 'Tungi mavzuga o‘tish' })
    api.call.mockResolvedValue([])
    const router = await testRouter()
    const CommandPalette = (await import('@/components/layout/CommandPalette.vue')).default
    mount(CommandPalette, { attachTo: document.body, global: { plugins: [router], stubs: { teleport: true } } })
    const { useUI } = await import('@/stores/ui')
    useUI().palette = true
    await flushPromises()
    const input = document.querySelector('input') as HTMLInputElement
    input.value = 'Tungi'
    input.dispatchEvent(new Event('input'))
    await flushPromises()
    const text = [...document.body.children].filter((e) => e.tagName !== 'SCRIPT').map((e) => e.textContent).join(' ')
    expect(text).toContain('Tungi mavzuga o‘tish')
  })
})
