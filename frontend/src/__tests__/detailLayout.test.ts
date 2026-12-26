import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { bootAs, stubBrowser, testRouter } from './helpers'

// The task panel's fields sit in three named groups (Work, Request, Organize). Since 2026-12-27 the
// Organize fields that are empty stay out of sight until "N more fields" is pressed (the owner: hide what is rarely used).
// Empty values all read "+ Choose" when they can be set and "—" when they cannot; the start date and
// the estimate are picked like the due date instead of raw browser inputs.
const api = vi.hoisted(() => ({ call: vi.fn(), upload: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), call: api.call, upload: api.upload }))

beforeAll(stubBrowser)
enableAutoUnmount(afterEach)
afterEach(() => {
  api.call.mockReset()
  api.upload.mockReset()
  vi.restoreAllMocks()
  document.body.innerHTML = ''
  localStorage.removeItem('flowtask.detail.more')
})

const BASE = {
  name: 'FT-00090',
  title: 'Invoice does not submit',
  description: '',
  status: 'To Do',
  priority: 'No Priority',
  task_type: 'Bug',
  requested_urgency: 'Medium',
  requested_by: 'emp@x.uz',
  owner: 'emp@x.uz',
  visibility: 'Standard',
  modified: '2026-12-20 10:00:00',
  creation: '2026-12-20 09:00:00',
  attachments: [],
  subtasks: [],
  checklist: [],
  followers: [],
  tags: [],
  users: {},
}
const PLAN = { edit: 1, follow: 1, plan: 1, manage_followers: 1 }

async function mountDetail(level: string, can: Record<string, number>, task: Record<string, unknown> = {}) {
  await bootAs(level)
  const router = await testRouter()
  await router.push('/all?task=FT-00090')
  const doc = { ...BASE, ...task }
  api.call.mockImplementation(async (method: string, args: any) => {
    if (method === 'tasks.get_task') return { ...doc, can }
    if (method === 'comments.timeline') return { items: [], users: {} }
    if (method === 'tasks.update_task') return { ...doc, ...args.values, can, modified: '2026-12-20 10:01:00' }
    return []
  })
  const TaskDetail = (await import('@/components/task/TaskDetail.vue')).default
  const w = mount(TaskDetail, { props: { name: 'FT-00090', mode: 'drawer' }, global: { plugins: [router] }, attachTo: document.body })
  await flushPromises()
  return w
}
const updates = () => api.call.mock.calls.filter(([m]) => m === 'tasks.update_task').map(([, a]) => a.values)
/** Group heading → the field labels under it, in order. */
function groups() {
  return Object.fromEntries(
    [...document.querySelectorAll<HTMLElement>('[data-prop-group]')].map((g) => [
      g.querySelector('h3')!.textContent!.trim(),
      [...g.querySelectorAll('dt')].map((d) => d.textContent!.trim()),
    ]),
  )
}
/** The value cell next to a field label. */
function value(label: string) {
  const dt = [...document.querySelectorAll('dt')].find((d) => d.textContent!.trim() === label)
  return dt?.nextElementSibling as HTMLElement | undefined
}
const buttonIn = (label: string) => value(label)!.querySelector('button') as HTMLButtonElement
async function choose(label: string, option: string) {
  buttonIn(label).click()
  await flushPromises()
  const el = [...document.querySelectorAll<HTMLElement>('[role=option], [role=menuitem], button')].find((o) => o.textContent?.trim().startsWith(option))
  expect(el, `${option} in the ${label} menu`).toBeTruthy()
  el!.click()
  await flushPromises()
}

describe('task panel field groups', () => {
  it('a developer reads Work, Request and Organize', async () => {
    await mountDetail('developer', PLAN)
    expect(groups()).toEqual({
      Work: ['Status', 'Assignee', 'Priority', 'Due date'],
      Request: ['Requester', 'Type', 'Requested urgency'],
      Organize: ['Start date', 'Estimate', 'Project', 'Team', 'Followers', 'Tags'],
    })
  })

  it('an employee sees only their part: no planning fields and no Organize group', async () => {
    await mountDetail('requester', { edit: 1, follow: 1 }, { status: 'Inbox', owner: 'dev@x.uz', requested_by: 'dev@x.uz', followers: ['boss@x.uz'] })
    expect(groups()).toEqual({
      Work: ['Status', 'Assignee', 'Due date'],
      Request: ['Requester', 'Type', 'Requested urgency', 'Followers'],
    })
  })

  it('a personal task has no Request group; its type is organised with the rest', async () => {
    await mountDetail('developer', PLAN, { visibility: 'Private', owner: 'dev@x.uz', assigned_to: 'dev@x.uz', task_type: 'Personal Task' })
    const g = groups()
    expect(Object.keys(g)).toEqual(['Work', 'Organize'])
    expect(g.Work.at(-1)).toBe('Type')
    expect(g.Organize).not.toContain('Type')
  })
})

/** A field label is on screen: neither it nor a box around it is hidden. */
const shown = (label: string) => {
  const dt = [...document.querySelectorAll('dt')].find((d) => d.textContent!.trim() === label)
  return !!dt && !dt.closest('.hidden')
}
const moreButton = () => [...document.querySelectorAll<HTMLButtonElement>('button')].find((b) => /more fields?$|Hide empty fields/.test(b.textContent!.trim()))!
const ORGANIZE = ['Start date', 'Estimate', 'Project', 'Team', 'Followers', 'Tags']

describe('empty fields out of the way', () => {
  it('shows the filled Organize fields and hides the empty ones until asked', async () => {
    await mountDetail('developer', PLAN, { project: 'P-0001', tags: ['office'] })
    expect(ORGANIZE.filter(shown)).toEqual(['Project', 'Tags'])
    expect(moreButton().textContent!.trim()).toBe('4 more fields')
    moreButton().click()
    await flushPromises()
    expect(ORGANIZE.filter(shown)).toEqual(ORGANIZE)
    expect(moreButton().textContent!.trim()).toBe('Hide empty fields')
  })

  it('keeps the main fields and the request in view whatever their values', async () => {
    await mountDetail('developer', PLAN)
    for (const label of ['Status', 'Assignee', 'Priority', 'Due date', 'Requester', 'Type', 'Requested urgency']) expect(shown(label), label).toBe(true)
  })

  it('remembers on this device that the empty fields were opened', async () => {
    const w = await mountDetail('developer', PLAN)
    moreButton().click()
    await flushPromises()
    w.unmount()
    await mountDetail('developer', PLAN)
    expect(ORGANIZE.filter(shown)).toEqual(ORGANIZE)
  })

  it('keeps a field in view once it is set, when the empty ones are hidden again', async () => {
    await mountDetail('developer', PLAN)
    moreButton().click()
    await flushPromises()
    await choose('Estimate', '2h')
    moreButton().click()
    await flushPromises()
    expect(shown('Estimate')).toBe(true)
    expect(shown('Start date')).toBe(false)
  })
})

describe('task panel empty values', () => {
  it('every empty value a developer can set reads "+ Choose"', async () => {
    await mountDetail('developer', PLAN)
    for (const label of ['Assignee', 'Priority', 'Start date', 'Estimate', 'Project', 'Team']) {
      expect(value(label)!.textContent!.replace(/\s+/g, ' ').trim(), label).toBe('Choose')
      expect(value(label)!.querySelector('svg.lucide-plus, [data-empty-plus]'), label).toBeTruthy()
    }
  })

  it('an empty value that cannot be changed reads "—", not an invitation', async () => {
    await mountDetail('developer', { edit: 1, follow: 1 }, { status: 'Done' })
    for (const label of ['Assignee', 'Priority', 'Start date', 'Estimate', 'Project', 'Team']) {
      expect(value(label)!.textContent!.trim(), label).toBe('—')
    }
  })
})

describe('start date and estimate', () => {
  it('the start date is picked from the same menu as the due date', async () => {
    await mountDetail('developer', PLAN)
    expect(value('Start date')!.querySelector('input[type=date]')).toBeNull()
    const { addDays, today } = await import('@/lib/dates')
    await choose('Start date', 'Tomorrow')
    expect(updates()).toContainEqual({ start_date: addDays(today(), 1) })
  })

  it('a start date in the past is not shown as overdue', async () => {
    await mountDetail('developer', PLAN, { start_date: '2026-12-01' })
    expect(buttonIn('Start date').className).not.toMatch(/text-danger/)
  })

  it('the estimate shows hours and minutes and is picked from presets', async () => {
    await mountDetail('developer', PLAN, { estimated_minutes: 90 })
    expect(value('Estimate')!.textContent!.trim()).toBe('1h 30m')
    await choose('Estimate', '2h')
    expect(updates()).toContainEqual({ estimated_minutes: 120 })
  })

  it('a custom estimate is typed in minutes, and it can be cleared', async () => {
    await mountDetail('developer', PLAN, { estimated_minutes: 30 })
    buttonIn('Estimate').click()
    await flushPromises()
    const input = document.querySelector<HTMLInputElement>('input[aria-label="Estimate in minutes"]')!
    input.value = '75'
    input.dispatchEvent(new Event('input'))
    input.form!.dispatchEvent(new Event('submit', { cancelable: true }))
    await flushPromises()
    expect(updates()).toContainEqual({ estimated_minutes: 75 })
    await choose('Estimate', 'No estimate')
    expect(updates()).toContainEqual({ estimated_minutes: null })
  })
})

/** The row of small buttons that stands in for empty lists (2026-12-27). */
const addButton = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('[data-add-row] button')].find((b) => b.textContent!.trim() === label)

describe('empty lists become small buttons', () => {
  it('an empty checklist is a "Checklist" button until pressed; then its input has the cursor', async () => {
    await mountDetail('developer', PLAN)
    expect(document.querySelector('input[aria-label="Add an item"]')).toBeNull()
    addButton('Checklist')!.click()
    await flushPromises()
    const input = document.querySelector<HTMLInputElement>('input[aria-label="Add an item"]')
    expect(input).toBeTruthy()
    expect(document.activeElement).toBe(input)
    expect(addButton('Checklist')).toBeUndefined()
  })

  it('an empty subtask list is a "Subtask" button until pressed; then its input has the cursor', async () => {
    await mountDetail('developer', PLAN)
    expect(document.querySelector('input[aria-label="Add a subtask"]')).toBeNull()
    addButton('Subtask')!.click()
    await flushPromises()
    const input = document.querySelector<HTMLInputElement>('input[aria-label="Add a subtask"]')
    expect(document.activeElement).toBe(input)
  })

  it('"File" opens the file picker while the empty attachments section stays out of sight', async () => {
    await mountDetail('developer', PLAN)
    const heading = [...document.querySelectorAll('h3')].find((h) => h.textContent!.trim() === 'Attachments')!
    expect(heading.closest('.hidden')).toBeTruthy()
    const click = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => undefined)
    addButton('File')!.click()
    expect(click.mock.contexts.some((el) => (el as HTMLInputElement).type === 'file')).toBe(true)
    click.mockRestore()
  })

  it('lists with something in them show as before, with no button for them', async () => {
    await mountDetail('developer', PLAN, {
      checklist: [{ name: 'c1', title: 'Order the desks', done: 0 }],
      attachments: [{ name: 'F1', file_name: 'plan.pdf', file_url: '/files/plan.pdf', file_size: 1000, owner: 'emp@x.uz' }],
    })
    expect(document.querySelector('input[aria-label="Add an item"]')).toBeTruthy()
    expect(addButton('Checklist')).toBeUndefined()
    expect(addButton('File')).toBeUndefined()
    const heading = [...document.querySelectorAll('h3')].find((h) => h.textContent!.trim() === 'Attachments')!
    expect(heading.closest('.hidden')).toBeNull()
  })

  it('an employee gets no list buttons they cannot use: only "File"', async () => {
    await mountDetail('requester', { edit: 1, follow: 1 }, { status: 'Inbox', owner: 'dev@x.uz', requested_by: 'dev@x.uz' })
    expect([...document.querySelectorAll('[data-add-row] button')].map((b) => b.textContent!.trim())).toEqual(['File'])
  })
})

/** The panel measures its own width; this makes it report one (jsdom lays nothing out). */
function panelWidth(width: number) {
  ;(globalThis as any).ResizeObserver = class {
    constructor(private cb: ResizeObserverCallback) {}
    observe(el: Element) { this.cb([{ target: el, contentRect: { width } } as any], this as any) }
    unobserve() {}
    disconnect() {}
  }
}

describe('two columns when the panel is wide (2026-12-27)', () => {
  afterEach(stubBrowser)

  it('puts the fields in the side column and the work in the main column', async () => {
    panelWidth(920)
    await mountDetail('developer', PLAN, { description: 'Move everyone in on the 23rd' })
    const side = document.querySelector('[data-side]')!, main = document.querySelector('[data-main]')!
    expect([...side.querySelectorAll('[data-prop-group] h3')].map((h) => h.textContent!.trim())).toEqual(['Work', 'Request', 'Organize'])
    expect(main.textContent).toContain('Move everyone in on the 23rd')
    expect(main.querySelector('[data-prop-group]')).toBeNull()
    expect([...document.querySelectorAll('button')].some((b) => b.textContent!.includes('Details'))).toBe(false)
  })

  it('on a narrow panel keeps the main fields in view and folds the rest under Details', async () => {
    panelWidth(600)
    await mountDetail('developer', PLAN)
    expect(shown('Status')).toBe(true)
    expect(shown('Due date')).toBe(true)
    expect(shown('Requester')).toBe(false)
    const details = [...document.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent!.includes('Details'))!
    expect(details.textContent).toContain('emp@x.uz · Bug · Medium')
    details.click()
    await flushPromises()
    expect(shown('Requester')).toBe(true)
    expect(details.getAttribute('aria-expanded')).toBe('true')
  })

  it('on a narrow panel an empty main field names itself, its label being for screen readers only', async () => {
    panelWidth(600)
    await mountDetail('developer', PLAN)
    expect(value('Assignee')!.textContent!.trim()).toBe('Assignee')
    expect(value('Priority')!.textContent!.trim()).toBe('Priority')
    expect(value('Due date')!.textContent!.trim()).toBe('Due date')
  })

  it('on a narrow panel an empty field that cannot be set still says which it is', async () => {
    panelWidth(600)
    await mountDetail('requester', { edit: 1, follow: 1 }, { status: 'Inbox', owner: 'dev@x.uz', requested_by: 'dev@x.uz' })
    expect(value('Assignee')!.textContent!.trim()).toBe('Assignee —')
    expect(value('Due date')!.textContent!.trim()).toBe('Due date —')
  })
})

/** Fixes after the review of 2026-12-27. */
describe('panel review fixes', () => {
  afterEach(stubBrowser)
  const following = (a: Node, b: Node) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)
  const heading = (text: string) => [...document.querySelectorAll('h3')].find((h) => h.textContent!.trim() === text)!

  it('on a narrow panel the main fields and Details come in reading order, before the history', async () => {
    panelWidth(600)
    await mountDetail('developer', PLAN)
    const work = heading('Work'), description = heading('Description')
    const details = [...document.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent!.includes('Details'))!
    const comment = document.querySelector('textarea:not([aria-label="Title"])')!
    expect(following(work, description)).toBe(true)
    expect(following(description, details)).toBe(true)
    expect(following(details, comment)).toBe(true)
  })

  it('keeps the attachments in view after an upload ends, until the file arrives', async () => {
    let finish!: (f: unknown) => void
    api.upload.mockImplementation(() => new Promise((r) => (finish = r)))
    await mountDetail('developer', PLAN)
    const paste = new Event('paste', { bubbles: true, cancelable: true })
    Object.defineProperty(paste, 'clipboardData', { value: { files: [new File(['x'], 'shot.png', { type: 'image/png' })] } })
    document.body.dispatchEvent(paste)
    await flushPromises()
    expect(heading('Attachments').closest('.hidden')).toBeNull()
    finish({ name: 'F9', file_name: 'shot.png', file_url: '/files/shot.png', file_size: 1 })
    await flushPromises()
    // the task is fetched again; until it lists the file the section must not vanish
    expect(heading('Attachments').closest('.hidden')).toBeNull()
    expect(addButton('File')).toBeUndefined()
  })

  it('takes files dropped anywhere on the panel', async () => {
    api.upload.mockResolvedValue({ name: 'F9', file_name: 'plan.pdf', file_url: '/files/plan.pdf', file_size: 1 })
    await mountDetail('developer', PLAN)
    const drop = new Event('drop', { bubbles: true, cancelable: true })
    Object.defineProperty(drop, 'dataTransfer', { value: { files: [new File(['x'], 'plan.pdf', { type: 'application/pdf' })], types: ['Files'] } })
    document.querySelector('textarea[aria-label="Title"]')!.dispatchEvent(drop)
    await flushPromises()
    expect(drop.defaultPrevented).toBe(true)
    expect(api.upload).toHaveBeenCalledTimes(1)
  })

  it('opens even where the browser blocks site storage', async () => {
    const real = Storage.prototype.getItem
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(function (this: Storage, k: string) {
      if (k === 'flowtask.detail.more') throw new DOMException('blocked', 'SecurityError')
      return real.call(this, k)
    })
    await mountDetail('developer', PLAN)
    expect(shown('Status')).toBe(true)
  })

  it('offers no Details on a narrow personal task of someone who has nothing to show there', async () => {
    panelWidth(600)
    await mountDetail('requester', { edit: 1, follow: 1 }, { visibility: 'Private', owner: 'dev@x.uz', requested_by: 'dev@x.uz', task_type: 'Personal Task' })
    expect([...document.querySelectorAll('button')].some((b) => b.textContent!.includes('Details'))).toBe(false)
  })
})
