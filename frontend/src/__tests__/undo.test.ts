import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { bootAs, stubBrowser, testRouter } from './helpers'

// F-35: "Undo" after "Mark as done" asks the server to put the task back where it was.
// Setting the old status directly fails for Waiting, because Done -> Waiting is not a normal move.
const api = vi.hoisted(() => ({ call: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), call: api.call }))

beforeAll(stubBrowser)
enableAutoUnmount(afterEach)
afterEach(() => {
  api.call.mockReset()
  document.body.innerHTML = ''
})

const waiting = { name: 'FT-00060', title: 'Asked the requester', status: 'Waiting', waiting_on: 'Requester', priority: 'No Priority', task_type: 'Bug', visibility: 'Company', modified: '2026-12-20 10:00:00', requested_by: 'emp@x.uz', assigned_to: 'dev@x.uz' }

describe('undo after mark as done', () => {
  it('undoes through the server, which restores Waiting and who it waits on', async () => {
    await bootAs('developer', 'dev@x.uz')
    const router = await testRouter()
    api.call.mockImplementation(async (method: string, args: any) => {
      if (method === 'tasks.update_task') return { ...waiting, ...args.values, waiting_on: null, modified: '2026-12-20 10:01:00', users: {} }
      if (method === 'tasks.task_action') return { ...waiting, modified: '2026-12-20 10:02:00', users: {} }
      return []
    })
    const { useTasks } = await import('@/stores/tasks')
    const { useUI } = await import('@/stores/ui')
    useTasks().upsert([{ ...waiting }] as any)
    const TaskRow = (await import('@/components/task/TaskRow.vue')).default
    const w = mount(TaskRow, { props: { name: 'FT-00060', columns: new Set<string>() }, global: { plugins: [router] } })
    await w.find('button[aria-label="Mark as done"]').trigger('click')
    await flushPromises()
    const toast = useUI().toasts.find((t) => t.action)
    expect(toast).toBeTruthy()
    toast!.action!.run()
    await flushPromises()
    const undo = api.call.mock.calls.filter(([m]) => m === 'tasks.task_action')
    expect(undo).toHaveLength(1)
    expect(undo[0][1]).toMatchObject({ name: 'FT-00060', action: 'undo_complete' })
    expect(api.call.mock.calls.filter(([m]) => m === 'tasks.update_task')).toHaveLength(1)
    expect(useTasks().byName['FT-00060'].status).toBe('Waiting')
  })
})
