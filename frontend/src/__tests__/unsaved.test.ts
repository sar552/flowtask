import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { bootAs, stubBrowser, testRouter } from './helpers'

// F-50: closing Quick Create, a comment edit or the project dialog must not drop what was typed.
// B-14 (frontend half): project and team saves send the copy they started from.
const api = vi.hoisted(() => ({ call: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), call: api.call }))

beforeAll(stubBrowser)
enableAutoUnmount(afterEach)
afterEach(() => {
  api.call.mockReset()
  document.body.innerHTML = ''
})

describe('unsaved input', () => {
  it('Quick Create keeps the typed task when closed and reopened', async () => {
    await bootAs('developer')
    const router = await testRouter()
    api.call.mockResolvedValue([])
    const { useUI } = await import('@/stores/ui')
    const ui = useUI()
    const QuickCreate = (await import('@/components/task/QuickCreate.vue')).default
    mount(QuickCreate, { global: { plugins: [router] }, attachTo: document.body })
    ui.openCreate()
    await flushPromises()
    const input = () => document.querySelector<HTMLInputElement>('input[aria-label="Task title"]')!
    input().value = 'Renew the SSL certificate'
    input().dispatchEvent(new Event('input'))
    ui.quickCreate.open = false
    await flushPromises()
    ui.openCreate()
    await flushPromises()
    expect(input().value).toBe('Renew the SSL certificate')
    const clear = [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Clear draft')
    expect(clear).toBeTruthy()
    clear!.click()
    await flushPromises()
    expect(input().value).toBe('')
  })

  it('closing the task with a changed comment edit asks first', async () => {
    await bootAs('developer')
    const router = await testRouter()
    const TASK = { name: 'FT-00080', title: 'Printer', status: 'To Do', priority: 'Medium', task_type: 'General Task', visibility: 'Company', modified: '2026-12-20 10:00:00', attachments: [], subtasks: [], checklist: [], followers: [], tags: [], can: { edit: 1, follow: 1 }, users: {} }
    api.call.mockImplementation(async (method: string) => {
      if (method === 'tasks.get_task') return { ...TASK }
      if (method === 'comments.timeline') return { items: [{ kind: 'comment', name: 'C-1', owner: 'dev@x.uz', content: 'first words', creation: '2026-12-20 10:00:00', files: [] }], users: {} }
      return []
    })
    const { useUI } = await import('@/stores/ui')
    const TaskDetail = (await import('@/components/task/TaskDetail.vue')).default
    const w = mount(TaskDetail, { props: { name: 'FT-00080', mode: 'drawer' }, global: { plugins: [router] }, attachTo: document.body })
    await flushPromises()
    await w.find('button[aria-label="Edit"]').trigger('click')
    await w.find('textarea[rows="3"]').setValue('better words')
    ;(w.vm as any).close()
    await flushPromises()
    expect(useUI().prompt?.title).toBe('Discard changes?')
    useUI().prompt!.resolve(null)
    await flushPromises()
    expect(w.emitted('close')).toBeUndefined()
  })

  it('the project dialog asks before dropping a typed project', async () => {
    await bootAs('developer')
    api.call.mockResolvedValue([])
    const { useUI } = await import('@/stores/ui')
    const ProjectDialog = (await import('@/components/layout/ProjectDialog.vue')).default
    const w = mount(ProjectDialog, { props: { open: true }, attachTo: document.body })
    await flushPromises()
    const name = document.querySelector<HTMLInputElement>('[role=dialog] input')!
    name.value = 'Warehouse app'
    name.dispatchEvent(new Event('input'))
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await flushPromises()
    expect(useUI().prompt?.title).toBe('Discard changes?')
    useUI().prompt!.resolve(null)
    await flushPromises()
    expect(w.emitted('close')).toBeUndefined()
  })

  it('editing a project sends the version it started from', async () => {
    await bootAs('developer')
    api.call.mockImplementation(async (method: string) => (method === 'workspace.save_project' ? { name: 'P-0001' } : []))
    const project = { name: 'P-0001', project_name: 'Website', color: '#5B5BD6', visibility: 'Team', members: [], archived: 0, modified: '2026-12-20 09:00:00' }
    const ProjectDialog = (await import('@/components/layout/ProjectDialog.vue')).default
    mount(ProjectDialog, { props: { open: true, project: project as any }, attachTo: document.body })
    await flushPromises()
    document.querySelector<HTMLFormElement>('[role=dialog] form')!.dispatchEvent(new Event('submit', { cancelable: true }))
    await flushPromises()
    const save = api.call.mock.calls.find(([m]) => m === 'workspace.save_project')!
    expect(save[1]).toMatchObject({ name: 'P-0001', modified: '2026-12-20 09:00:00' })
  })
})
