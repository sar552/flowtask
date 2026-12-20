import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { bootAs, stubBrowser, testRouter } from './helpers'

// F-41: a live update must not replace a title being typed; leaving the task with an unsaved
// description asks first, whichever way the user leaves (sidebar, Back, another task).
const api = vi.hoisted(() => ({ call: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), call: api.call }))

beforeAll(stubBrowser)
enableAutoUnmount(afterEach)
afterEach(() => {
  api.call.mockReset()
  document.body.innerHTML = ''
})

const TASK = { name: 'FT-00070', title: 'Printer jams', description: '', status: 'To Do', priority: 'Medium', task_type: 'General Task', visibility: 'Company', modified: '2026-12-20 10:00:00', attachments: [], subtasks: [], checklist: [], followers: [], tags: [], can: { edit: 1, follow: 1, plan: 1 }, users: {} }

async function mountDetail() {
  await bootAs('developer')
  const router = await testRouter()
  await router.push('/all?task=FT-00070')
  api.call.mockImplementation(async (method: string) => {
    if (method === 'tasks.get_task') return { ...TASK }
    if (method === 'comments.timeline') return { items: [], users: {} }
    return []
  })
  const TaskDetail = (await import('@/components/task/TaskDetail.vue')).default
  const w = mount(TaskDetail, { props: { name: 'FT-00070', mode: 'drawer' }, global: { plugins: [router] }, attachTo: document.body })
  await flushPromises()
  const { useTasks } = await import('@/stores/tasks')
  const { useUI } = await import('@/stores/ui')
  return { w, router, store: useTasks(), ui: useUI() }
}

describe('task detail edits', () => {
  it('a live update does not replace the title being typed', async () => {
    const { w, store } = await mountDetail()
    const title = w.find('textarea[aria-label="Title"]')
    ;(title.element as HTMLTextAreaElement).focus()
    await title.setValue('Printer jams on floor 2')
    store.upsert([{ ...TASK, title: 'Printer jams (renamed by someone)', modified: '2026-12-20 10:05:00' }] as any)
    await flushPromises()
    expect((title.element as HTMLTextAreaElement).value).toBe('Printer jams on floor 2')
  })

  it('a live update still shows when the title is not being edited', async () => {
    const { w, store } = await mountDetail()
    store.upsert([{ ...TASK, title: 'Renamed elsewhere', modified: '2026-12-20 10:05:00' }] as any)
    await flushPromises()
    expect((w.find('textarea[aria-label="Title"]').element as HTMLTextAreaElement).value).toBe('Renamed elsewhere')
  })

  it('leaving through the sidebar with an unsaved description asks first', async () => {
    const { w, router, ui } = await mountDetail()
    await w.find('[role=button].rich').trigger('click')
    await flushPromises()
    await w.find(`#desc-FT-00070`).setValue('Steps: open the tray')
    const nav = router.push('/my')
    await flushPromises()
    expect(ui.prompt?.title).toBe('Discard changes?')
    ui.prompt!.resolve(null)
    await nav
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/all')
  })

  it('opening another task with an unsaved description asks first', async () => {
    const { w, router, ui } = await mountDetail()
    await w.find('[role=button].rich').trigger('click')
    await flushPromises()
    await w.find(`#desc-FT-00070`).setValue('Steps: open the tray')
    const nav = router.push('/all?task=FT-00071')
    await flushPromises()
    expect(ui.prompt?.title).toBe('Discard changes?')
    ui.prompt!.resolve('ok')
    await nav
    await flushPromises()
    expect(router.currentRoute.value.query.task).toBe('FT-00071')
  })
})
