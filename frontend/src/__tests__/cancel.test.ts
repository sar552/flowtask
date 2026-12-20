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

const task = (name: string, extra: Record<string, unknown> = {}) => ({
  name, title: 'Task ' + name, status: 'To Do', priority: 'Medium', task_type: 'General Task', visibility: 'Company',
  modified: '2026-12-20 10:00:00', requested_by: null, ...extra,
})

describe('asking why a task is cancelled', () => {
  it('requires a reason when someone else asked for the task, as the server does', async () => {
    await bootAs('developer', 'dev@x.uz')
    const { askCancelReason } = await import('@/lib/cancel')
    const { useUI } = await import('@/stores/ui')
    const ui = useUI()
    const answer = askCancelReason([task('FT-00001', { requested_by: 'emp@x.uz' }) as any])
    expect(ui.prompt?.needText).toBe(true)
    expect(ui.prompt?.placeholder).toBe('Reason the requester will see')
    ui.prompt!.resolve('Duplicate of FT-00002')
    expect(await answer).toBe('Duplicate of FT-00002')
  })

  it('leaves the reason optional for my own tasks', async () => {
    await bootAs('developer', 'dev@x.uz')
    const { askCancelReason } = await import('@/lib/cancel')
    const { useUI } = await import('@/stores/ui')
    const ui = useUI()
    const answer = askCancelReason([task('FT-00001', { requested_by: 'dev@x.uz' }) as any, task('FT-00002') as any])
    expect(ui.prompt?.needText).toBe(false)
    expect(ui.prompt?.placeholder).toBe('Reason (optional)')
    ui.prompt!.resolve('')
    expect(await answer).toBe('')
  })

  it('closes an older question instead of leaving it waiting forever', async () => {
    await bootAs('developer')
    const { useUI } = await import('@/stores/ui')
    const ui = useUI()
    const first = ui.ask({ title: 'One', confirmLabel: 'OK' })
    const second = ui.ask({ title: 'Two', confirmLabel: 'OK' })
    expect(await first).toBeNull()
    ui.prompt!.resolve('yes')
    expect(await second).toBe('yes')
  })
})

describe('every place that can cancel asks the reason', () => {
  it('subtasks: cancelling a requested subtask sends the reason', async () => {
    await bootAs('developer', 'dev@x.uz')
    const router = await testRouter()
    const { useTasks } = await import('@/stores/tasks')
    const { useUI } = await import('@/stores/ui')
    const store = useTasks()
    const parent = task('FT-00010')
    const child = task('FT-00011', { requested_by: 'emp@x.uz', parent_task: 'FT-00010' })
    store.upsert([parent, child] as any)
    api.call.mockImplementation(async (method: string, args: any) => ({ ...child, ...args.values, modified: '2026-12-20 10:01:00', users: {} }))
    const Subtasks = (await import('@/components/task/Subtasks.vue')).default
    const StatusPicker = (await import('@/components/task/StatusPicker.vue')).default
    const w = mount(Subtasks, { props: { task: parent as any, subtasks: [child as any], editable: true }, global: { plugins: [router] } })
    w.findComponent(StatusPicker).vm.$emit('change', 'Cancelled')
    await flushPromises()
    const ui = useUI()
    expect(ui.prompt?.needText).toBe(true)
    ui.prompt!.resolve('Not needed any more')
    await flushPromises()
    const sent = api.call.mock.calls.find((c) => c[0] === 'tasks.update_task')
    expect(sent?.[1].values).toMatchObject({ status: 'Cancelled', reason: 'Not needed any more' })
  })

  it('a list row: backing out of the question changes nothing', async () => {
    await bootAs('developer', 'dev@x.uz')
    const router = await testRouter()
    const { useTasks } = await import('@/stores/tasks')
    const { useUI } = await import('@/stores/ui')
    useTasks().upsert([task('FT-00020', { requested_by: 'emp@x.uz' })] as any)
    const TaskRow = (await import('@/components/task/TaskRow.vue')).default
    const StatusPicker = (await import('@/components/task/StatusPicker.vue')).default
    const w = mount(TaskRow, { props: { name: 'FT-00020', columns: new Set<string>() }, global: { plugins: [router] } })
    w.findComponent(StatusPicker).vm.$emit('change', 'Cancelled')
    await flushPromises()
    const ui = useUI()
    expect(ui.prompt?.needText).toBe(true)
    ui.prompt!.resolve(null)
    await flushPromises()
    expect(api.call).not.toHaveBeenCalled()
  })
})
