import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { h } from 'vue'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { bootAs, stubBrowser, testRouter } from './helpers'

// Found in the 32-step browser run (e2e4): list rows carry counts ([done, total], a file count)
// where the open task carries the items. A list reload wrote the counts over the items, the panel
// then showed an empty checklist, and the next added item was saved as the whole checklist.
const api = vi.hoisted(() => ({ call: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), call: api.call }))

beforeAll(stubBrowser)
enableAutoUnmount(afterEach)
afterEach(() => api.call.mockReset())

const N = 'FT-00004'
const base = { name: N, title: 'Checklist task', status: 'In Progress', priority: 'Medium', task_type: 'General Task', visibility: 'Standard', modified: '2026-12-21 00:30:00', tags: [], comments: 0 }
const items = [
  { name: 'c1', title: 'Reproduce', done: 1 },
  { name: 'c2', title: 'Fix', done: 0 },
]
const sub = { ...base, name: 'FT-00005', title: 'Check the server log', status: 'Done' }
const file = { name: 'f1', file_name: 'screen.png', file_url: '/private/files/screen.png', is_image: true }
const detail = { ...base, checklist: items, subtasks: [sub], attachments: [file] }
const listRow = { ...base, checklist: [1, 2], subtasks: [1, 1], attachments: 1 }

describe('a task open in the panel while its list reloads', () => {
  it('keeps the checklist, subtasks and files the panel shows', async () => {
    await bootAs('developer')
    const { useTasks } = await import('@/stores/tasks')
    const store = useTasks()
    store.upsert([structuredClone(detail)] as any)
    store.absorb({ tasks: [structuredClone(listRow)], users: {}, has_more: false } as any)
    expect(store.byName[N].checklist).toEqual(items)
    expect(store.byName[N].subtasks).toEqual([sub])
    expect(store.byName[N].attachments).toEqual([file])
  })

  it('an item added after the reload is saved together with the earlier ones', async () => {
    await bootAs('developer')
    const sent: any[] = []
    api.call.mockImplementation(async (method: string, args: any) => {
      if (method === 'tasks.update_task') {
        sent.push(args.values.checklist)
        return { ...detail, checklist: args.values.checklist, users: {} }
      }
      return []
    })
    const { useTasks } = await import('@/stores/tasks')
    const store = useTasks()
    store.upsert([structuredClone(detail)] as any)
    store.absorb({ tasks: [structuredClone(listRow)], users: {}, has_more: false } as any)
    const Checklist = (await import('@/components/task/Checklist.vue')).default
    const panel = { render: () => h(Checklist, { task: N, items: store.byName[N].checklist as any, editable: true }) }
    const w = mount(panel)
    await w.find('input[aria-label="Add an item"]').setValue('Test')
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(sent).toHaveLength(1)
    expect(sent[0].map((i: any) => i.title)).toEqual(['Reproduce', 'Fix', 'Test'])
  })
})

describe('a list row of a task that was opened in the panel', () => {
  it('still shows checklist, subtask and file counts', async () => {
    await bootAs('developer')
    const router = await testRouter()
    const { useTasks } = await import('@/stores/tasks')
    useTasks().upsert([structuredClone(detail)] as any)
    const TaskRow = (await import('@/components/task/TaskRow.vue')).default
    const w = mount(TaskRow, { props: { name: N, columns: new Set<string>() }, global: { plugins: [router] } })
    expect(w.find('[title="Checklist"]').text()).toBe('1/2')
    expect(w.find('[title="Subtasks"]').text()).toBe('1/1')
    expect(w.find('[title="Attachments"]').text()).toBe('1')
  })

  it('shows the counts the list sends when the task was never opened', async () => {
    await bootAs('developer')
    const router = await testRouter()
    const { useTasks } = await import('@/stores/tasks')
    useTasks().absorb({ tasks: [{ ...structuredClone(listRow), name: 'FT-00009' }], users: {}, has_more: false } as any)
    const TaskRow = (await import('@/components/task/TaskRow.vue')).default
    const w = mount(TaskRow, { props: { name: 'FT-00009', columns: new Set<string>() }, global: { plugins: [router] } })
    expect(w.find('[title="Checklist"]').text()).toBe('1/2')
    expect(w.find('[title="Subtasks"]').text()).toBe('1/1')
    expect(w.find('[title="Attachments"]').text()).toBe('1')
  })
})
