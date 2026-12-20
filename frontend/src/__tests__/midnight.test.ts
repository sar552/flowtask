import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { bootAs, stubBrowser, testRouter } from './helpers'

// F-36: a tab left open overnight must move "today" at midnight, in the user's time zone (Asia/Tashkent, +5).
const api = vi.hoisted(() => ({ call: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), call: api.call }))

beforeAll(stubBrowser)
enableAutoUnmount(afterEach)
afterEach(() => {
  api.call.mockReset()
  vi.useRealTimers()
  document.body.innerHTML = ''
})

describe('today after midnight', () => {
  it('useToday moves to the next day at local midnight', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'Date'] })
    vi.setSystemTime(new Date('2026-12-20T18:50:00Z')) // 23:50 in Tashkent
    await bootAs('developer')
    const { useToday } = await import('@/lib/dates')
    const day = useToday()
    expect(day.value).toBe('2026-12-20')
    vi.setSystemTime(new Date('2026-12-20T19:01:00Z')) // 00:01
    vi.advanceTimersByTime(61_000)
    expect(day.value).toBe('2026-12-21')
  })

  it('the Today page reloads its lists when the day changes', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'Date'] })
    vi.setSystemTime(new Date('2026-12-20T18:50:00Z'))
    await bootAs('developer')
    const router = await testRouter()
    api.call.mockResolvedValue({ tasks: [], users: {}, has_more: false })
    const TodayView = (await import('@/views/TodayView.vue')).default
    mount(TodayView, { global: { plugins: [router], stubs: { teleport: true } } })
    await flushPromises()
    const before = api.call.mock.calls.filter(([m]) => m === 'tasks.list_tasks').length
    expect(before).toBeGreaterThan(0)
    vi.setSystemTime(new Date('2026-12-20T19:01:00Z'))
    vi.advanceTimersByTime(61_000)
    await flushPromises()
    expect(api.call.mock.calls.filter(([m]) => m === 'tasks.list_tasks').length).toBeGreaterThan(before)
  })

  it('the deadline picker offers the new day as Today', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'Date'] })
    vi.setSystemTime(new Date('2026-12-20T18:50:00Z'))
    await bootAs('developer')
    const DuePicker = (await import('@/components/task/DuePicker.vue')).default
    const w = mount(DuePicker, { props: { date: null }, attachTo: document.body })
    vi.setSystemTime(new Date('2026-12-20T19:01:00Z'))
    vi.advanceTimersByTime(61_000)
    await flushPromises()
    const vm = w.vm as any
    expect(vm.quick?.[0]?.value ?? (w.vm as any).$?.setupState?.quick?.[0]?.value).toBe('2026-12-21')
  })
})
