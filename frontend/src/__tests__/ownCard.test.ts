import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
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

// A fresh Inbox holds only unassigned requests, so no loaded task carries my own card.
const request = { name: 'FT-00030', title: 'Printer is offline', status: 'Inbox', priority: 'No Priority', task_type: 'Bug', visibility: 'Company', modified: '2026-12-20 10:00:00', requested_by: 'emp@x.uz', assigned_to: null }
const assigneeButton = () => document.querySelector('button[aria-label^="Assignee: "]') as HTMLButtonElement

describe('my own name in assignee pickers', () => {
  it('the Accept dialog shows my name, not my email, before any task of mine is loaded', async () => {
    await bootAs('developer', 'dev@x.uz')
    const router = await testRouter()
    const { useTasks } = await import('@/stores/tasks')
    useTasks().upsert([{ ...request }] as any, { 'emp@x.uz': { name: 'emp@x.uz', full_name: 'Employee', image: null } })
    api.call.mockResolvedValue([])
    const AcceptForm = (await import('@/components/task/AcceptForm.vue')).default
    mount(AcceptForm, { props: { name: 'FT-00030', open: true }, global: { plugins: [router], stubs: { teleport: true } }, attachTo: document.body })
    await flushPromises()

    expect(assigneeButton().getAttribute('aria-label')).toBe('Assignee: Test User')
    expect(assigneeButton().textContent).toContain('Test User')
    expect(assigneeButton().textContent).not.toContain('dev@x.uz')
  })

  it('the New Task dialog shows my name on the assignee button', async () => {
    await bootAs('developer', 'dev@x.uz')
    const router = await testRouter()
    api.call.mockResolvedValue([])
    const QuickCreate = (await import('@/components/task/QuickCreate.vue')).default
    const w = mount(QuickCreate, { attachTo: document.body, global: { plugins: [router], stubs: { teleport: true } } })
    const { useUI } = await import('@/stores/ui')
    useUI().openCreate()
    await flushPromises()

    expect(w.text()).toContain('Test User')
    expect(w.text()).not.toContain('dev@x.uz')
  })
})
