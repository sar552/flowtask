import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import css from '@/styles/main.css?raw'
import { bootAs, stubBrowser, testRouter } from './helpers'

// F-43: phones can select several tasks, save a view, leave the full task page, and
// typing in a field does not make iOS zoom the page.
const api = vi.hoisted(() => ({ call: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), call: api.call }))

beforeAll(stubBrowser)
enableAutoUnmount(afterEach)
afterEach(() => {
  api.call.mockReset()
  vi.useRealTimers()
  document.body.innerHTML = ''
})

const task = { name: 'FT-00041', title: 'Scanner offline', status: 'To Do', priority: 'No Priority', task_type: 'Bug', visibility: 'Company', modified: '2026-12-20 10:00:00', requested_by: 'emp@x.uz', assigned_to: 'dev@x.uz' }

/** End of the block that starts at `from` (brace matching). */
function blockEnd(from: number) {
  let depth = 0
  for (let i = css.indexOf('{', from); i < css.length; i++) {
    if (css[i] === '{') depth++
    else if (css[i] === '}' && --depth === 0) return i
  }
  return -1
}

function touch(el: Element, type: string, x = 10, y = 10) {
  const e = new Event(type, { bubbles: true, cancelable: true })
  Object.assign(e, { pointerType: 'touch', clientX: x, clientY: y, button: 0 })
  el.dispatchEvent(e)
}

async function row(selecting = false) {
  await bootAs('developer')
  const router = await testRouter()
  const { useTasks } = await import('@/stores/tasks')
  useTasks().upsert([{ ...task }] as any)
  api.call.mockResolvedValue([])
  const TaskRow = (await import('@/components/task/TaskRow.vue')).default
  return mount(TaskRow, { props: { name: 'FT-00041', columns: new Set<string>(), selecting }, global: { plugins: [router] }, attachTo: document.body })
}

describe('phones', () => {
  it('fields are 16 px on touch screens, and that rule beats the size utilities', () => {
    const layerEnd = blockEnd(css.indexOf('@layer base'))
    const m = /@media \(pointer: coarse\)\s*\{[^@]*textarea[^{]*\{[^}]*font-size:\s*16px/.exec(css.slice(layerEnd))
    expect(m, 'an unlayered coarse-pointer rule sets inputs to 16px').not.toBeNull()
    expect(m![0]).toMatch(/input/)
    expect(m![0]).toMatch(/select/)
  })

  it('a long press on a row selects it and does not open it', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const w = await row()
    touch(w.element, 'pointerdown')
    vi.advanceTimersByTime(600)
    touch(w.element, 'pointerup')
    await w.trigger('click')
    expect(w.emitted('toggle')?.[0]).toEqual(['FT-00041', false])
    expect(w.emitted('open')).toBeUndefined()
  })

  it('a press that moves (a scroll) selects nothing', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const w = await row()
    touch(w.element, 'pointerdown', 10, 10)
    touch(w.element, 'pointermove', 10, 60)
    vi.advanceTimersByTime(600)
    expect(w.emitted('toggle')).toBeUndefined()
  })

  it('a short tap opens the task', async () => {
    const w = await row()
    touch(w.element, 'pointerdown')
    touch(w.element, 'pointerup')
    await w.trigger('click')
    expect(w.emitted('open')?.[0]).toEqual(['FT-00041'])
    expect(w.emitted('toggle')).toBeUndefined()
  })

  it('while selecting, a tap adds the row instead of opening it, and the box shows', async () => {
    const w = await row(true)
    touch(w.element, 'pointerdown')
    touch(w.element, 'pointerup')
    await w.trigger('click')
    expect(w.emitted('toggle')?.[0]).toEqual(['FT-00041', false])
    expect(w.emitted('open')).toBeUndefined()
    expect([...w.find('button[role=checkbox]').element.classList]).not.toContain('hidden')
  })

  it('Save view is offered on phones too', async () => {
    await bootAs('developer')
    const router = await testRouter()
    api.call.mockResolvedValue([])
    const FilterBar = (await import('@/components/task/FilterBar.vue')).default
    const state = reactive({ search: '', sort: '', group: 'none', layout: 'list' as const, filters: { status: ['To Do'] } as Record<string, any> })
    mount(FilterBar, { props: { state, active: 1 }, global: { plugins: [router] }, attachTo: document.body })
    await flushPromises()
    const save = document.querySelector('button[aria-label="Save view"]')
    expect(save).not.toBeNull()
    expect([...save!.classList]).not.toContain('hidden')
  })

  it('the full task page has a Back button', async () => {
    await bootAs('developer')
    const router = await testRouter()
    await router.push('/task/FT-00041')
    api.call.mockImplementation(async (method: string) => {
      if (method === 'tasks.get_task') return { ...task, description: '', attachments: [], subtasks: [], checklist: [], followers: [], tags: [], can: { edit: 1 }, users: {} }
      if (method === 'comments.timeline') return { items: [], users: {} }
      return []
    })
    const TaskDetail = (await import('@/components/task/TaskDetail.vue')).default
    const w = mount(TaskDetail, { props: { name: 'FT-00041', mode: 'page' }, global: { plugins: [router] }, attachTo: document.body })
    await flushPromises()
    const back = w.find('button[aria-label="Back"]')
    expect(back.exists()).toBe(true)
    await back.trigger('click')
    expect(w.emitted('close')).toBeTruthy()
  })
})

describe('followers', () => {
  it('an employee sees who follows a request but cannot add or remove people (F-52)', async () => {
    await bootAs('requester', 'emp@x.uz')
    const router = await testRouter()
    await router.push('/requests?task=FT-00042')
    api.call.mockImplementation(async (method: string) => {
      if (method === 'tasks.get_task')
        return { ...task, name: 'FT-00042', status: 'Inbox', description: '', attachments: [], subtasks: [], checklist: [], followers: ['boss@x.uz'], tags: [], can: { edit: 1, follow: 1, manage_followers: 0 }, users: { 'boss@x.uz': { name: 'boss@x.uz', full_name: 'The Boss', image: null } } }
      if (method === 'comments.timeline') return { items: [], users: {} }
      return []
    })
    const TaskDetail = (await import('@/components/task/TaskDetail.vue')).default
    const w = mount(TaskDetail, { props: { name: 'FT-00042', mode: 'drawer' }, global: { plugins: [router] }, attachTo: document.body })
    await flushPromises()
    expect(w.text()).toContain('The Boss')
    const dd = w.findAll('dt').find((d) => d.text() === 'Followers')!.element.nextElementSibling!
    expect(dd.querySelector('button')).toBeNull()
  })
})
