import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { bootAs, stubBrowser, testRouter } from './helpers'

// F-39: archived projects stay out of the sidebar and pickers; the project tab lives in the URL;
// an unknown project says so instead of showing a blank page.
const api = vi.hoisted(() => ({ call: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), call: api.call }))

beforeAll(stubBrowser)
enableAutoUnmount(afterEach)
afterEach(() => {
  api.call.mockReset()
  document.body.innerHTML = ''
  localStorage.clear()
})

const proj = (name: string, project_name: string, archived = 0) => ({ name, project_name, color: '#5B5BD6', archived, members: [], progress: { total: 0, done: 0, open: 0 } })
const ACTIVE = proj('P-0001', 'Website')
const OLD = proj('P-0002', 'Old CRM', 1)

function server() {
  api.call.mockImplementation(async (method: string, args: any) => {
    if (method === 'workspace.list_projects') {
      if (args?.archived_only) return [OLD]
      return args?.include_archived ? [ACTIVE, OLD] : [ACTIVE]
    }
    if (method === 'tasks.list_tasks') return { tasks: [], users: {}, has_more: false }
    return []
  })
}

describe('projects', () => {
  it('showing archived projects does not put them in the sidebar list', async () => {
    await bootAs('developer')
    const router = await testRouter()
    server()
    const { useProjects } = await import('@/stores/projects')
    const projects = useProjects()
    const ProjectsView = (await import('@/views/ProjectsView.vue')).default
    const w = mount(ProjectsView, { global: { plugins: [router], stubs: { teleport: true } } })
    await flushPromises()
    const toggle = w.findAll('button').find((b) => b.text().includes('Archived'))!
    await toggle.trigger('click')
    await flushPromises()
    expect(w.text()).toContain('Old CRM')
    expect(projects.list.map((p) => p.name)).toEqual(['P-0001'])
  })

  it('the project tab is kept in the URL', async () => {
    await bootAs('developer')
    const router = await testRouter()
    server()
    await router.push('/projects/P-0001?tab=done')
    const ProjectView = (await import('@/views/ProjectView.vue')).default
    const w = mount(ProjectView, { global: { plugins: [router], stubs: { teleport: true } } })
    await flushPromises()
    const selected = w.find('[role=tab][aria-selected=true]')
    expect(selected.text()).toBe('Completed')
    const list = api.call.mock.calls.filter(([m]) => m === 'tasks.list_tasks').at(-1)!
    expect(list[1].filters.completed).toBe(true)
    await w.findAll('[role=tab]').find((t) => t.text() === 'All')!.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query.tab).toBe('all')
  })

  it('an unknown project says it was not found', async () => {
    await bootAs('developer')
    const router = await testRouter()
    server()
    await router.push('/projects/P-9999')
    const ProjectView = (await import('@/views/ProjectView.vue')).default
    const w = mount(ProjectView, { global: { plugins: [router], stubs: { teleport: true } } })
    await flushPromises()
    expect(w.text()).toContain('Project not found')
    expect(api.call.mock.calls.some(([m]) => m === 'tasks.list_tasks')).toBe(false)
  })
})
