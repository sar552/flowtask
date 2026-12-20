import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { bootAs, stubBrowser } from './helpers'

// Controls from the audit's list of 17 that did nothing (F-08, F-25). They were checked in a
// real browser; these tests keep them working.
const api = vi.hoisted(() => ({ call: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), call: api.call }))

beforeAll(stubBrowser)
enableAutoUnmount(afterEach)
afterEach(() => {
  api.call.mockReset()
  document.body.innerHTML = ''
})

const option = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('[data-popover] button')].find((b) => b.textContent?.trim().startsWith(label))

async function bulkBar() {
  await bootAs('developer')
  api.call.mockImplementation(async (method: string, args: any) => {
    if (method === 'tasks.bulk_update') return { updated: [], failed: [] }
    if (method === 'workspace.people') return []
    if (method === 'workspace.list_projects') return []
    return null
  })
  const BulkBar = (await import('@/components/task/BulkBar.vue')).default
  const selected = ref(['FT-00011', 'FT-00012'])
  const Host = defineComponent({ setup: () => () => h(BulkBar, { selected: selected.value, 'onUpdate:selected': (v: string[]) => (selected.value = v) }) })
  const w = mount(Host, { attachTo: document.body })
  await flushPromises()
  const open = async (label: string) => {
    const btn = w.findAll('button').find((b) => b.text() === label)!
    await btn.trigger('click')
    await flushPromises()
  }
  const sent = () => api.call.mock.calls.filter(([m]) => m === 'tasks.bulk_update').map(([, a]) => a.values)
  return { open, sent }
}

describe('bulk actions (F-08)', () => {
  it('Unassigned clears the assignee of every selected task', async () => {
    const { open, sent } = await bulkBar()
    await open('Assignee')
    option('Unassigned')!.click()
    await flushPromises()
    expect(sent()).toEqual([{ assigned_to: null }])
  })

  it('No project takes the selected tasks out of their project', async () => {
    const { open, sent } = await bulkBar()
    await open('Project')
    option('No project')!.click()
    await flushPromises()
    expect(sent()).toEqual([{ project: null }])
  })

  it('No date clears the due date', async () => {
    const { open, sent } = await bulkBar()
    await open('Due date')
    option('No date')!.click()
    await flushPromises()
    expect(sent()).toEqual([{ due_date: null }])
  })

  it('To Do is sent like any other status', async () => {
    const { open, sent } = await bulkBar()
    await open('Status')
    option('To Do')!.click()
    await flushPromises()
    expect(sent()).toEqual([{ status: 'To Do' }])
  })
})

describe('status menu numbers (F-25)', () => {
  it('the number shown next to a status picks it', async () => {
    await bootAs('developer')
    const StatusPicker = (await import('@/components/task/StatusPicker.vue')).default
    const changes: string[] = []
    const w = mount(StatusPicker, { props: { status: 'Inbox', onChange: (s: string) => changes.push(s) }, attachTo: document.body })
    await w.find('button').trigger('click')
    await flushPromises()
    const hints = [...document.querySelectorAll('[data-popover] [role="option"]')].map((o) => o.textContent?.replace(/\s+/g, ' ').trim())
    const inProgress = hints.find((t) => t?.startsWith('In Progress'))!
    const key = inProgress.slice(-1)
    document.querySelector('[data-popover] [role="listbox"]')!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
    await flushPromises()
    expect(changes).toEqual(['In Progress'])
  })
})
