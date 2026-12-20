import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h } from 'vue'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { bootAs, observers, stubBrowser, testRouter } from './helpers'

// Only the server calls are faked; composables, components and stores are the real ones.
const api = vi.hoisted(() => ({ call: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), call: api.call }))

beforeAll(stubBrowser)
enableAutoUnmount(afterEach)
afterEach(() => {
  api.call.mockReset()
  vi.useRealTimers()
  document.body.innerHTML = ''
  localStorage.clear()
})

function row(name: string, extra: Record<string, unknown> = {}) {
  return { name, title: 'Task ' + name, status: 'To Do', priority: 'Medium', task_type: 'General Task', visibility: 'Company', modified: '2026-12-20 10:00:00', ...extra }
}
const page = (names: string[]) => ({ tasks: names.map((n) => row(n)), users: {}, has_more: false })
const listCalls = () => api.call.mock.calls.filter((c) => c[0] === 'tasks.list_tasks')

/** The All Tasks screen's list wiring: URL state feeding the server list. */
async function listScreen() {
  await bootAs('developer')
  const router = await testRouter()
  api.call.mockImplementation(async (method: string) => (method === 'tasks.list_tasks' ? page(['FT-00001', 'FT-00002']) : {}))
  const { useListState } = await import('@/lib/useListState')
  const { useTaskList } = await import('@/lib/useTaskList')
  let s!: ReturnType<typeof useListState>
  const Comp = defineComponent({
    setup() {
      s = useListState({ layout: 'list' })
      const query = computed(() => ({ view: 'all', filters: s.state.filters, search: s.search.value, sort: s.state.sort }))
      useTaskList(query)
      return () => h('div')
    },
  })
  mount(Comp, { global: { plugins: [router] } })
  await flushPromises()
  return { router, s: () => s }
}

describe('list and URL state', () => {
  it('does not reload the list when a task opens or closes in the drawer', async () => {
    const { router, s } = await listScreen()
    await router.push({ query: { status: 'To Do' } })
    await flushPromises()
    const filters = s().state.filters
    const before = listCalls().length
    await router.push({ query: { status: 'To Do', task: 'FT-00001' } })
    await flushPromises()
    await router.push({ query: { status: 'To Do' } })
    await flushPromises()
    expect(listCalls().length).toBe(before)
    expect(s().state.filters).toBe(filters)
  })

  it('fetches a filter change once, not again after the URL catches up', async () => {
    vi.useFakeTimers()
    const { s } = await listScreen()
    const before = listCalls().length
    s().state.filters = { priority: ['High'] }
    await flushPromises()
    await vi.advanceTimersByTimeAsync(400)
    await flushPromises()
    expect(listCalls().length).toBe(before + 1)
  })

  it('waits for the user to stop typing before searching', async () => {
    vi.useFakeTimers()
    const { s } = await listScreen()
    const before = listCalls().length
    for (const text of ['i', 'in', 'inv', 'invo', 'invoice']) {
      s().state.search = text
      await vi.advanceTimersByTimeAsync(60)
    }
    expect(listCalls().length).toBe(before)
    await vi.advanceTimersByTimeAsync(400)
    await flushPromises()
    expect(listCalls().length).toBe(before + 1)
    expect(listCalls().at(-1)![1].search).toBe('invoice')
  })
})

/** A task list with rows already in the store, as a view renders it. */
async function taskList(names = ['FT-00001', 'FT-00002', 'FT-00003', 'FT-00004']) {
  await bootAs('developer')
  const router = await testRouter()
  const { useTasks } = await import('@/stores/tasks')
  useTasks().upsert(names.map((n) => row(n)) as any)
  const TaskList = (await import('@/components/task/TaskList.vue')).default
  const selected: string[][] = []
  const w = mount(TaskList, {
    props: { names, columns: [], 'onUpdate:selected': (v: string[]) => selected.push(v) },
    global: { plugins: [router] },
    attachTo: document.body,
  })
  await flushPromises()
  const press = async (key: string, init: KeyboardEventInit = {}, target: EventTarget = document.body) => {
    const ev = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
    target.dispatchEvent(ev)
    await flushPromises()
    return ev
  }
  const active = () => document.querySelector('[data-task] > span.bg-accent')?.closest('[data-task]')?.getAttribute('data-task') ?? null
  return { w, router, press, active, selected }
}

describe('list keyboard', () => {
  it('moves with J/K and opens the highlighted task with Enter', async () => {
    const { router, press, active } = await taskList()
    await press('j')
    await press('j')
    expect(active()).toBe('FT-00002')
    await press('k')
    expect(active()).toBe('FT-00001')
    await press('Enter')
    expect(router.currentRoute.value.query.task).toBe('FT-00001')
  })

  it('works on a Russian keyboard layout too', async () => {
    const { press, active } = await taskList()
    await press('о', { code: 'KeyJ' })
    await press('о', { code: 'KeyJ' })
    expect(active()).toBe('FT-00002')
  })

  it('leaves Enter on a focused button alone', async () => {
    const { router, press } = await taskList()
    await press('j')
    const button = document.createElement('button')
    document.body.appendChild(button)
    button.focus()
    const ev = await press('Enter', {}, button)
    expect(router.currentRoute.value.query.task).toBeUndefined()
    expect(ev.defaultPrevented).toBe(false)
  })

  it('ignores keys another control already handled', async () => {
    const { press, active } = await taskList()
    const ev = new KeyboardEvent('keydown', { key: 'j', bubbles: true, cancelable: true })
    ev.preventDefault()
    window.dispatchEvent(ev)
    await flushPromises()
    expect(active()).toBeNull()
  })

  it('stays out of the way while a menu, dialog or the task drawer is open', async () => {
    const { router, press, active } = await taskList()
    const menu = document.createElement('div')
    menu.setAttribute('data-popover', '')
    document.body.appendChild(menu)
    await press('j')
    expect(active()).toBeNull()
    menu.remove()

    const dialog = document.createElement('div')
    dialog.setAttribute('role', 'dialog')
    document.body.appendChild(dialog)
    await press('j')
    expect(active()).toBeNull()
    dialog.remove()

    await router.push({ query: { task: 'FT-00003' } })
    const scroll = await press('ArrowDown')
    expect(active()).toBeNull()
    expect(scroll.defaultPrevented).toBe(false)
  })

  it('selects a range with Shift+X', async () => {
    const { press, selected } = await taskList()
    await press('j')
    await press('x')
    await press('j')
    await press('j')
    await press('X', { shiftKey: true })
    expect(selected.at(-1)).toEqual(['FT-00001', 'FT-00002', 'FT-00003'])
  })
})

describe('loading more rows', () => {
  async function longList() {
    await bootAs('developer')
    const router = await testRouter()
    const names = ['FT-00001', 'FT-00002']
    const { useTasks } = await import('@/stores/tasks')
    useTasks().upsert(names.map((n) => row(n)) as any)
    const TaskList = (await import('@/components/task/TaskList.vue')).default
    const more: number[] = []
    const Wrap = defineComponent({
      props: { names: { type: Array, required: true } },
      setup: (p) => () =>
        h('div', { class: 'scroller', style: 'overflow-y: auto; height: 300px' }, [
          h(TaskList, { names: p.names as string[], columns: [], hasMore: true, onLoadMore: () => more.push(1) }),
        ]),
    })
    const w = mount(Wrap, { props: { names }, global: { plugins: [router] }, attachTo: document.body })
    await flushPromises()
    return { w, more, names }
  }

  it('watches the scrolling list, not the window, for the end of the rows', async () => {
    const { w } = await longList()
    expect(observers.at(-1).root).toBe(w.find('.scroller').element)
  })

  it('asks for the next page again when the end is still on screen after a page arrives', async () => {
    const { w, more, names } = await longList()
    observers.at(-1).fire(true)
    expect(more.length).toBe(1)
    const { useTasks } = await import('@/stores/tasks')
    useTasks().upsert([row('FT-00003')] as any)
    observers.at(-1).targets = []
    await w.setProps({ names: [...names, 'FT-00003'] })
    await flushPromises()
    // Observing again makes the browser report the end of the list afresh.
    expect(observers.at(-1).targets.length).toBeGreaterThan(0)
  })

  it('offers a Show more button when scrolling does not trigger loading', async () => {
    const { w, more } = await longList()
    const button = w.findAll('button').find((b) => b.text() === 'Show more')
    expect(button).toBeTruthy()
    await button!.trigger('click')
    expect(more.length).toBe(1)
  })
})
