import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { bootAs, deferred, stubBrowser, testRouter } from './helpers'

// Only the server calls are faked; components and stores are the real ones.
const api = vi.hoisted(() => ({ call: vi.fn(), logout: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), call: api.call, logout: api.logout }))

beforeAll(stubBrowser)
enableAutoUnmount(afterEach)
afterEach(() => {
  api.call.mockReset()
  api.logout.mockReset()
  vi.useRealTimers()
  document.body.innerHTML = ''
})

async function sidebar(level = 'developer') {
  await bootAs(level)
  const router = await testRouter()
  api.call.mockResolvedValue([])
  const Sidebar = (await import('@/components/layout/Sidebar.vue')).default
  const w = mount(Sidebar, { global: { plugins: [router], stubs: { ProjectDialog: true } }, attachTo: document.body })
  await flushPromises()
  return w
}
const byLabel = (label: string) => [...document.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === label || b.textContent?.trim() === label) as HTMLButtonElement | undefined
const option = (label: string) => [...document.querySelectorAll('[role=option]')].find((o) => o.textContent?.includes(label)) as HTMLElement | undefined

describe('signing out', () => {
  it('every role has a Log out button that ends the session', async () => {
    for (const level of ['requester', 'developer']) {
      await sidebar(level)
      expect(byLabel('Log out')).toBeTruthy()
      byLabel('Log out')!.click()
      await flushPromises()
      expect(api.logout).toHaveBeenCalled()
      api.logout.mockReset()
      document.body.innerHTML = ''
    }
  })
})

describe('mobile navigation', () => {
  it('shows how many tasks are mine on the My Tasks tab', async () => {
    await bootAs('developer')
    const router = await testRouter()
    const { useCounts } = await import('@/stores/counts')
    useCounts().c = { my: 3, inbox: 2 }
    const MobileNav = (await import('@/components/layout/MobileNav.vue')).default
    const w = mount(MobileNav, { global: { plugins: [router] } })
    const my = w.findAll('a').find((a) => a.text().includes('My Tasks'))!
    expect(my.text()).toContain('3')
  })
})

describe('saved views in the sidebar', () => {
  const view = (extra = {}) => ({ name: 'SV-1', title: 'Urgent bugs', view_type: 'list', is_favorite: 1, query: { route: '/tasks', filters: { priority: ['Urgent'] } }, ...extra })

  it('a favorite view can be taken out of favorites, renamed and deleted', async () => {
    const w = await sidebar()
    const { useViews } = await import('@/stores/views')
    const { useUI } = await import('@/stores/ui')
    const views = useViews()
    views.list = [view() as any]
    await flushPromises()
    api.call.mockResolvedValue({})

    byLabel('View options')!.click()
    await flushPromises()
    option('Remove from favorites')!.click()
    await flushPromises()
    expect(views.list[0].is_favorite).toBe(0)
    expect(api.call).toHaveBeenCalledWith('account.save_view', { name: 'SV-1', values: { is_favorite: 0 } })

    byLabel('View options')!.click()
    await flushPromises()
    option('Rename')!.click()
    await flushPromises()
    useUI().prompt!.resolve('Urgent bugs (mine)')
    await flushPromises()
    expect(views.list[0].title).toBe('Urgent bugs (mine)')
    expect(api.call).toHaveBeenCalledWith('account.save_view', { name: 'SV-1', values: { title: 'Urgent bugs (mine)' } })

    byLabel('View options')!.click()
    await flushPromises()
    option('Delete view')!.click()
    await flushPromises()
    expect(views.list).toEqual([])
    void w
  })

  it('puts the view back and says so when the server refuses', async () => {
    await sidebar()
    const { useViews } = await import('@/stores/views')
    const { useUI } = await import('@/stores/ui')
    const views = useViews()
    views.list = [view() as any]
    const { ApiError } = await import('@/lib/api')
    api.call.mockRejectedValue(new ApiError('No connection to the server'))
    await views.toggleFavorite(views.list[0]).catch(() => undefined)
    expect(views.list[0].is_favorite).toBe(1)
    await views.remove('SV-1').catch(() => undefined)
    expect(views.list.map((v) => v.name)).toEqual(['SV-1'])
    await views.rename(views.list[0], 'New name').catch(() => undefined)
    expect(views.list[0].title).toBe('Urgent bugs')
    expect(useUI().toasts.some((t) => t.text === 'No connection to the server')).toBe(true)
  })
})

describe('preferences', () => {
  it('undoes a preference the server did not save, and says so', async () => {
    vi.useFakeTimers()
    await bootAs('developer')
    const { useSession } = await import('@/stores/session')
    const { useUI } = await import('@/stores/ui')
    const { ApiError } = await import('@/lib/api')
    const held = deferred()
    api.call.mockImplementation(() => held.promise)
    const session = useSession()
    session.setPref('theme', 'Dark')
    expect(session.prefs.theme).toBe('Dark')
    await vi.advanceTimersByTimeAsync(500)
    held.reject(new ApiError('No connection to the server'))
    await flushPromises()
    expect(session.prefs.theme).toBe('System')
    expect(useUI().toasts.some((t) => t.text.includes('Could not save'))).toBe(true)
  })

  it('keeps a newer choice made while the failed save was on its way', async () => {
    vi.useFakeTimers()
    await bootAs('developer')
    const { useSession } = await import('@/stores/session')
    const { ApiError } = await import('@/lib/api')
    const held = deferred()
    api.call.mockImplementationOnce(() => held.promise).mockResolvedValue({})
    const session = useSession()
    session.setPref('theme', 'Dark')
    await vi.advanceTimersByTimeAsync(500)
    session.setPref('theme', 'Light')
    held.reject(new ApiError('No connection to the server'))
    await flushPromises()
    expect(session.prefs.theme).toBe('Light')
  })
})
