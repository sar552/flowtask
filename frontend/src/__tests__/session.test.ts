import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { bootAs, stubBrowser, testRouter } from './helpers'

// The real API layer, with the network faked at fetch().
beforeAll(stubBrowser)
enableAutoUnmount(afterEach)
afterEach(() => {
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

/** Answers each URL with the given response; counts the calls. */
function network(routes: Record<string, () => Response>) {
  const hits: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      hits.push(url)
      const key = Object.keys(routes).find((k) => url.includes(k))
      if (!key) throw new TypeError('Failed to fetch')
      return routes[key]()
    }),
  )
  return hits
}

describe('when the session ends or changes', () => {
  it('a signed-out session is reported as such, not as "no permission"', async () => {
    await bootAs('developer')
    network({
      'tasks.list_tasks': () => json(403, { exc_type: 'PermissionError', _server_messages: JSON.stringify([JSON.stringify({ message: 'Not permitted' })]) }),
      'frappe.auth.get_logged_user': () => json(403, { exc_type: 'PermissionError' }),
    })
    const { call, sessionEnded } = await import('@/lib/api')
    await expect(call('tasks.list_tasks')).rejects.toMatchObject({ type: 'SessionExpired' })
    expect(sessionEnded.value).toBe(true)
  })

  it('a real permission refusal stays a permission refusal', async () => {
    await bootAs('developer')
    network({
      'tasks.get_task': () => json(403, { exc_type: 'PermissionError' }),
      'frappe.auth.get_logged_user': () => json(200, { message: 'dev@x.uz' }),
    })
    const { call, sessionEnded } = await import('@/lib/api')
    await expect(call('tasks.get_task', { name: 'FT-1' })).rejects.toMatchObject({ type: 'PermissionError' })
    expect(sessionEnded.value).toBe(false)
  })

  it('a stale security token (signed in again elsewhere) asks to sign in again', async () => {
    await bootAs('developer')
    network({ 'tasks.update_task': () => json(400, { exc_type: 'CSRFTokenError' }) })
    const { call, sessionEnded } = await import('@/lib/api')
    await expect(call('tasks.update_task', { name: 'FT-1', values: {} })).rejects.toMatchObject({ type: 'SessionExpired' })
    expect(sessionEnded.value).toBe(true)
  })

  it('many refusals at once check the session only once', async () => {
    await bootAs('developer')
    const hits = network({
      'tasks.list_tasks': () => json(403, { exc_type: 'PermissionError' }),
      'frappe.auth.get_logged_user': () => json(403, {}),
    })
    const { call } = await import('@/lib/api')
    await Promise.allSettled([call('tasks.list_tasks'), call('tasks.list_tasks'), call('tasks.list_tasks')])
    expect(hits.filter((u) => u.includes('get_logged_user')).length).toBe(1)
  })

  it('the app says so, without throwing away the page, and offers to sign in', async () => {
    await bootAs('developer')
    const router = await testRouter()
    network({})
    const { sessionEnded } = await import('@/lib/api')
    const SessionBanner = (await import('@/components/layout/SessionBanner.vue')).default
    const w = mount(SessionBanner, { global: { plugins: [router] } })
    expect(w.text()).toBe('')
    sessionEnded.value = true
    await flushPromises()
    expect(w.text()).toContain('Your session has ended')
    const link = w.find('a')
    expect(link.attributes('href')).toContain('/login?redirect-to=')
    expect(link.attributes('target')).toBe('_blank')
  })
})

describe('carrying on after signing in again', () => {
  it('picks up the new session without reloading, so nothing typed is lost', async () => {
    await bootAs('developer', 'dev@x.uz')
    network({ 'account.session_token': () => json(200, { message: { user: 'dev@x.uz', csrf_token: 'fresh' } }) })
    const { refreshSession, sessionEnded } = await import('@/lib/api')
    const { getBoot } = await import('@/lib/boot')
    sessionEnded.value = true
    expect(await refreshSession()).toBe(true)
    expect(sessionEnded.value).toBe(false)
    expect(getBoot().csrf_token).toBe('fresh')
  })

  it('reloads when someone else signed in, so nobody acts under the wrong name', async () => {
    await bootAs('developer', 'dev@x.uz')
    network({ 'account.session_token': () => json(200, { message: { user: 'other@x.uz', csrf_token: 'fresh' } }) })
    const reload = vi.fn()
    vi.stubGlobal('location', { ...window.location, reload, pathname: '/flowtask/inbox' })
    const { refreshSession } = await import('@/lib/api')
    await refreshSession()
    expect(reload).toHaveBeenCalled()
  })

  it('stays signed out (and says so) if the user has not signed in yet', async () => {
    await bootAs('developer', 'dev@x.uz')
    network({ 'account.session_token': () => json(403, { exc_type: 'PermissionError' }), 'frappe.auth.get_logged_user': () => json(403, {}) })
    const { refreshSession, sessionEnded } = await import('@/lib/api')
    sessionEnded.value = true
    expect(await refreshSession()).toBe(false)
    expect(sessionEnded.value).toBe(true)
  })
})
