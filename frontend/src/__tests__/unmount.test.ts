import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { bootAs, stubBrowser, testRouter } from './helpers'

// F-37: a typing timer that outlives its page must not write the old page's search onto the new one.
const api = vi.hoisted(() => ({ call: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), call: api.call }))

beforeAll(stubBrowser)
enableAutoUnmount(afterEach)
afterEach(() => {
  api.call.mockReset()
  vi.useRealTimers()
  document.body.innerHTML = ''
})

describe('timers stop when the page goes away', () => {
  it('a task list: leaving within 250 ms of typing keeps the next page clean', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await bootAs('developer')
    const router = await testRouter()
    await router.push('/all')
    const { useListState } = await import('@/lib/useListState')
    let st: any
    const Host = defineComponent({ setup() { st = useListState({ layout: 'list' }); return () => h('div') } })
    const w = mount(Host, { global: { plugins: [router] } })
    st.state.search = 'printer'
    await flushPromises()
    w.unmount()
    await router.push('/projects/P-0001')
    vi.advanceTimersByTime(500)
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/projects/P-0001')
    expect(router.currentRoute.value.query).toEqual({})
  })

  it('my requests: leaving within 250 ms of typing keeps the next page clean', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await bootAs('requester', 'emp@x.uz')
    const router = await testRouter()
    api.call.mockResolvedValue({ tasks: [], users: {}, has_more: false })
    const RequestsHome = (await import('@/views/RequestsHome.vue')).default
    const w = mount(RequestsHome, { global: { plugins: [router], stubs: { teleport: true } } })
    await flushPromises()
    await w.find('input[data-page-search]').setValue('printer')
    w.unmount()
    await router.push('/task/FT-00001')
    vi.advanceTimersByTime(500)
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/task/FT-00001')
    expect(router.currentRoute.value.query).toEqual({})
  })
})
