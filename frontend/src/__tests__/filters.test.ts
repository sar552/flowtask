import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { bootAs, stubBrowser, testRouter } from './helpers'

// Only the server calls are faked; components and stores are the real ones.
const api = vi.hoisted(() => ({ call: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), call: api.call }))

beforeAll(stubBrowser)
enableAutoUnmount(afterEach)
afterEach(() => {
  api.call.mockReset()
  document.body.innerHTML = ''
})

async function filterBar(level = 'developer') {
  await bootAs(level)
  const router = await testRouter()
  api.call.mockImplementation(async (method: string) => {
    if (method === 'tasks.tag_options') return [{ tag: 'invoice', count: 4 }, { tag: 'printer', count: 1 }]
    return []
  })
  const FilterBar = (await import('@/components/task/FilterBar.vue')).default
  const state = reactive({ search: '', sort: '', group: 'none', layout: 'list' as const, filters: {} as Record<string, any> })
  const w = mount(FilterBar, { props: { state, active: 0 }, global: { plugins: [router] }, attachTo: document.body })
  ;(document.querySelector('button[aria-label="Filter"]') as HTMLButtonElement).click()
  await flushPromises()
  const facet = async (label: string) => {
    ;[...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === label)!.click()
    await flushPromises()
  }
  return { w, state, facet }
}

describe('filters', () => {
  it('a developer can filter by tag, from the tags actually in use', async () => {
    const { state, facet } = await filterBar()
    await facet('Tags')
    expect(api.call).toHaveBeenCalledWith('tasks.tag_options', expect.anything())
    const invoice = [...document.querySelectorAll('[role=option]')].find((o) => o.textContent?.includes('invoice')) as HTMLElement
    invoice.click()
    await flushPromises()
    expect(state.filters.tags).toEqual(['invoice'])
  })

  it('can show only completed, or only unfinished, tasks', async () => {
    const { state, facet } = await filterBar()
    await facet('More')
    const radio = (label: string) => [...document.querySelectorAll('label')].find((l) => l.textContent?.trim() === label)!.querySelector('input') as HTMLInputElement
    radio('Completed').click()
    await flushPromises()
    expect(state.filters.completed).toBe(true)
    radio('Not completed').click()
    await flushPromises()
    expect(state.filters.completed).toBe(false)
    radio('Any').click()
    await flushPromises()
    expect(state.filters.completed).toBeUndefined()
  })

  it('an employee does not get the tag filter (tags are internal)', async () => {
    await filterBar('requester')
    expect([...document.querySelectorAll('button')].some((b) => b.textContent?.trim() === 'Tags')).toBe(false)
  })

  it('shows dates in chips the way the rest of the app writes them', async () => {
    const { w, state } = await filterBar()
    state.filters.due_from = '2026-12-01'
    state.filters.due_to = '2026-12-31'
    await flushPromises()
    expect(w.text()).not.toContain('2026-12-01')
    expect(w.text()).toContain('Due: 1 Dec – 31 Dec')
  })
})
