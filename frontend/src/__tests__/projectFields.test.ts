import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { bootAs, stubBrowser, testRouter } from './helpers'

// Spec §21: a project has an icon, an owner, a team and a start date, set from the project form.
const api = vi.hoisted(() => ({ call: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), call: api.call }))

beforeAll(stubBrowser)
enableAutoUnmount(afterEach)
afterEach(() => {
  api.call.mockReset()
  document.body.innerHTML = ''
})

const PEOPLE = [
  { name: 'dev@x.uz', full_name: 'Dev One' },
  { name: 'lead@x.uz', full_name: 'Lead Two' },
]
function backend(method: string) {
  if (method === 'workspace.list_teams') return [{ name: 'T-1', team_name: 'Backend', disabled: 0, members: [] }]
  if (method === 'workspace.people') return PEOPLE
  if (method === 'workspace.save_project') return { name: 'P-0001' }
  return []
}
const byLabel = (label: string) => [...document.querySelectorAll<HTMLElement>('[aria-label]')].find((e) => e.getAttribute('aria-label')!.startsWith(label))
const field = (label: string) => [...document.querySelectorAll('label')].find((l) => l.querySelector('span')?.textContent?.trim() === label)?.querySelector('input, select') as HTMLInputElement | HTMLSelectElement | undefined

describe('project form', () => {
  it('sets the icon, owner, team and start date of a new project', async () => {
    await bootAs('developer')
    api.call.mockImplementation(async (m: string) => backend(m))
    const ProjectDialog = (await import('@/components/layout/ProjectDialog.vue')).default
    mount(ProjectDialog, { props: { open: true }, attachTo: document.body })
    await flushPromises()

    const name = document.querySelector<HTMLInputElement>('[role=dialog] input')!
    name.value = 'Server room'
    name.dispatchEvent(new Event('input'))
    // icon: a radio group of named icons
    const icons = byLabel('Icon')!
    expect(icons.getAttribute('role')).toBe('radiogroup')
    const server = [...icons.querySelectorAll<HTMLElement>('[role=radio]')].find((r) => r.getAttribute('aria-label') === 'Server')!
    server.click()
    // start date and team
    const start = field('Start date') as HTMLInputElement
    start.value = '2026-12-21'
    start.dispatchEvent(new Event('input'))
    const team = field('Team') as HTMLSelectElement
    expect([...team.options].map((o) => o.textContent?.trim())).toContain('Backend')
    team.value = 'T-1'
    team.dispatchEvent(new Event('change'))
    // owner: starts as me, can be handed to another developer
    const owner = byLabel('Owner')!
    expect(owner.getAttribute('aria-label')).toBe('Owner: Test User')
    owner.click()
    await flushPromises()
    ;[...document.querySelectorAll<HTMLElement>('[role=option]')].find((o) => o.textContent?.includes('Lead Two'))!.click()
    await flushPromises()

    document.querySelector<HTMLFormElement>('[role=dialog] form')!.dispatchEvent(new Event('submit', { cancelable: true }))
    await flushPromises()
    const save = api.call.mock.calls.find(([m]) => m === 'workspace.save_project')!
    expect(save[1].values).toMatchObject({ project_name: 'Server room', icon: 'server', start_date: '2026-12-21', team: 'T-1', project_owner: 'lead@x.uz' })
  })

  it('opens an existing project with its icon, owner, team and start date', async () => {
    await bootAs('developer')
    api.call.mockImplementation(async (m: string) => backend(m))
    const project = { name: 'P-0001', project_name: 'Website', icon: 'globe', color: '#5B5BD6', project_owner: 'lead@x.uz', team: 'T-1', visibility: 'Team', start_date: '2026-12-01', target_date: '2026-12-31', members: [], archived: 0, modified: '2026-12-20 09:00:00' }
    const { useTasks } = await import('@/stores/tasks')
    useTasks().addUsers({ 'lead@x.uz': PEOPLE[1] })
    const ProjectDialog = (await import('@/components/layout/ProjectDialog.vue')).default
    mount(ProjectDialog, { props: { open: true, project: project as any }, attachTo: document.body })
    await flushPromises()
    const globe = [...byLabel('Icon')!.querySelectorAll('[role=radio]')].find((r) => r.getAttribute('aria-label') === 'Globe')!
    expect(globe.getAttribute('aria-checked')).toBe('true')
    expect((field('Start date') as HTMLInputElement).value).toBe('2026-12-01')
    expect((field('Team') as HTMLSelectElement).value).toBe('T-1')
    expect(byLabel('Owner')!.getAttribute('aria-label')).toBe('Owner: Lead Two')
  })

  it('the sidebar shows each project with its icon', async () => {
    await bootAs('developer')
    api.call.mockResolvedValue([])
    const router = await testRouter()
    const { useProjects } = await import('@/stores/projects')
    useProjects().list = [{ name: 'P-0001', project_name: 'Website', icon: 'globe', color: '#2563EB', members: [], archived: 0, visibility: 'Team' } as any]
    const Sidebar = (await import('@/components/layout/Sidebar.vue')).default
    const w = mount(Sidebar, { global: { plugins: [router], stubs: { ProjectDialog: true } }, attachTo: document.body })
    await flushPromises()
    const link = w.findAll('a').find((a) => a.text().includes('Website'))!
    expect(link.find('[data-project-icon=globe]').exists()).toBe(true)
  })
})
