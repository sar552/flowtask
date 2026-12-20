import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { bootAs, stubBrowser, testRouter } from './helpers'

// A-04 (frontend): a timer that ran over a day is stopped and flagged on the server; the app
// asks the user to check it, and lets them correct, confirm or delete the time.
const api = vi.hoisted(() => ({ call: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), call: api.call }))

beforeAll(stubBrowser)
enableAutoUnmount(afterEach)
afterEach(() => {
  api.call.mockReset()
  document.body.innerHTML = ''
})

const LONG = { name: 'TE-0009', task: 'FT-00012', task_title: 'Server backup', started_at: '2026-12-18 09:00:00', ended_at: '2026-12-19 11:00:00', minutes: 1560 }

async function mountBanner(review = [LONG]) {
  await bootAs('developer')
  const router = await testRouter()
  api.call.mockImplementation(async (method: string) => {
    if (method === 'time.get_timer') return { entry: null, now: '2026-12-20 12:00:00', review }
    if (method === 'time.update_entry' || method === 'time.delete_entry') return { ok: true }
    return []
  })
  const { useTimer } = await import('@/stores/timer')
  await useTimer().load()
  const TimerReview = (await import('@/components/layout/TimerReview.vue')).default
  const w = mount(TimerReview, { global: { plugins: [router] }, attachTo: document.body })
  await flushPromises()
  return w
}

describe('long timer review', () => {
  it('says which timer ran too long', async () => {
    const w = await mountBanner()
    expect(w.text()).toContain('FT-00012')
    expect(w.text()).toContain('26h')
  })

  it('saves the corrected time and clears the warning', async () => {
    const w = await mountBanner()
    await w.find('input[aria-label="Hours"]').setValue(2)
    await w.find('input[aria-label="Minutes"]').setValue(30)
    await w.find('form').trigger('submit')
    await flushPromises()
    const call = api.call.mock.calls.find(([m]) => m === 'time.update_entry')!
    expect(call[1]).toMatchObject({ name: 'TE-0009', minutes: 150 })
    expect(w.text()).not.toContain('FT-00012')
  })

  it('can keep the time as it was', async () => {
    const w = await mountBanner()
    await w.findAll('button').find((b) => b.text() === 'It was right')!.trigger('click')
    await flushPromises()
    expect(api.call.mock.calls.find(([m]) => m === 'time.update_entry')![1]).toMatchObject({ name: 'TE-0009', minutes: 1560 })
  })

  it('can delete the time', async () => {
    const w = await mountBanner()
    await w.findAll('button').find((b) => b.text() === 'Delete')!.trigger('click')
    await flushPromises()
    expect(api.call.mock.calls.find(([m]) => m === 'time.delete_entry')![1]).toMatchObject({ name: 'TE-0009' })
    expect(w.text()).not.toContain('FT-00012')
  })

  it('shows nothing when no time waits for a check', async () => {
    const w = await mountBanner([])
    expect(w.text()).toBe('')
  })
})

describe('manual time next to a running timer', () => {
  it('warns that the time may be counted twice', async () => {
    await bootAs('developer')
    api.call.mockImplementation(async (method: string) => {
      if (method === 'time.add_entry') return { name: 'TE-0010', minutes: 30, overlaps_timer: true }
      return { name: 'FT-00012', title: 'Server backup', status: 'In Progress', users: {} }
    })
    const { useUI } = await import('@/stores/ui')
    const TimeTracker = (await import('@/components/task/TimeTracker.vue')).default
    const w = mount(TimeTracker, { props: { task: { name: 'FT-00012', actual_minutes: 0 } as any }, attachTo: document.body })
    await w.findAll('button').find((b) => b.text().includes('Add time'))!.trigger('click')
    await flushPromises()
    const minutes = document.querySelector<HTMLInputElement>('input[type=number]')!
    minutes.value = '30'
    minutes.dispatchEvent(new Event('input'))
    document.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
    await flushPromises()
    expect(useUI().toasts.map((t) => t.text).join(' ')).toMatch(/timer is running/i)
  })
})
