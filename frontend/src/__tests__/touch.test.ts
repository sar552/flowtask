import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import css from '@/styles/main.css?raw'
import { bootAs, stubBrowser, testRouter } from './helpers'

// Phones: every control must be big enough for a finger, and nothing may exist only on mouse hover.
const api = vi.hoisted(() => ({ call: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), call: api.call }))

beforeAll(stubBrowser)
enableAutoUnmount(afterEach)
afterEach(() => {
  api.call.mockReset()
  document.body.innerHTML = ''
  localStorage.clear()
})

/** The rules that apply only on touch screens (pointer: coarse). */
function coarseRules() {
  const at = css.indexOf('@media (pointer: coarse)')
  if (at < 0) return ''
  let depth = 0
  for (let i = css.indexOf('{', at); i < css.length; i++) {
    if (css[i] === '{') depth++
    else if (css[i] === '}' && --depth === 0) return css.slice(at, i + 1)
  }
  return ''
}

/** True when the class list hides the control from someone who cannot hover (a finger). */
function hiddenWithoutHover(el: Element) {
  const cls = [...el.classList]
  return cls.includes('hidden') || cls.includes('opacity-0') || cls.includes('invisible')
}

const task = { name: 'FT-00040', title: 'Fix the printer', status: 'To Do', priority: 'No Priority', task_type: 'Bug', visibility: 'Company', modified: '2026-12-20 10:00:00', requested_by: 'emp@x.uz', assigned_to: 'dev@x.uz' }

describe('touch screens', () => {
  it('every button and link gets a hit area of at least 44 px', () => {
    const rules = coarseRules()
    expect(rules).not.toBe('')
    expect(rules).toMatch(/button/)
    expect(rules).toMatch(/a\[href\]/)
    expect(rules).toMatch(/44px/)
  })

  it('menu rows are at least 44 px tall', () => {
    expect(coarseRules()).toMatch(/\[role='option'\][^{]*\{[^}]*min-height:\s*44px/)
  })

  it('a checklist item can be removed without a mouse', async () => {
    await bootAs('developer')
    const Checklist = (await import('@/components/task/Checklist.vue')).default
    const w = mount(Checklist, { props: { task: 'FT-00040', items: [{ title: 'Call the vendor', done: 0 }], editable: true } })
    const remove = w.find('button[aria-label="Remove"]')
    expect(remove.exists()).toBe(true)
    expect(hiddenWithoutHover(remove.element)).toBe(false)
  })

  it('a board card can be moved without a mouse', async () => {
    await bootAs('developer')
    const router = await testRouter()
    api.call.mockImplementation(async (method: string, args: any) => {
      if (method === 'tasks.board') return { columns: { 'To Do': { tasks: [{ ...task }], has_more: false } }, users: {} }
      if (method === 'tasks.list_tasks') return { tasks: args?.filters?.status?.[0] === 'To Do' ? [{ ...task }] : [], users: {}, has_more: false }
      return []
    })
    const Board = (await import('@/components/task/Board.vue')).default
    const w = mount(Board, { props: { filters: {} }, global: { plugins: [router] }, attachTo: document.body })
    await flushPromises()
    const move = w.find('button[aria-label="Move to"]')
    expect(move.exists()).toBe(true)
    expect(hiddenWithoutHover(move.element)).toBe(false)
  })

  it('a project can be starred without a mouse', async () => {
    await bootAs('developer')
    const router = await testRouter()
    api.call.mockImplementation(async (method: string) => {
      if (method === 'workspace.list_projects') return [{ name: 'P-0001', project_name: 'Website', color: '#5B5BD6', members: [], progress: { total: 0, done: 0, open: 0 } }]
      return []
    })
    const ProjectsView = (await import('@/views/ProjectsView.vue')).default
    const w = mount(ProjectsView, { global: { plugins: [router] }, attachTo: document.body })
    await flushPromises()
    const star = w.findAll('button').find((b) => /favorites/i.test(b.attributes('aria-label') || ''))
    expect(star).toBeTruthy()
    expect(hiddenWithoutHover(star!.element)).toBe(false)
  })

  it('the row select box is not hidden from touch tablets', async () => {
    await bootAs('developer')
    const router = await testRouter()
    const { useTasks } = await import('@/stores/tasks')
    useTasks().upsert([{ ...task }] as any)
    api.call.mockResolvedValue([])
    const TaskRow = (await import('@/components/task/TaskRow.vue')).default
    const w = mount(TaskRow, { props: { name: 'FT-00040', columns: new Set<string>() }, global: { plugins: [router] } })
    const select = w.find('button[role=checkbox]')
    expect(select.exists()).toBe(true)
    expect([...select.element.classList]).not.toContain('opacity-0')
  })
})
