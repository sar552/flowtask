import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { h } from 'vue'
import { bootAs, stubBrowser, testRouter } from './helpers'

// F-42: what a screen reader is told, and avatar initials that can be read.
const api = vi.hoisted(() => ({ call: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), call: api.call }))

beforeAll(stubBrowser)
enableAutoUnmount(afterEach)
afterEach(() => {
  api.call.mockReset()
  document.body.innerHTML = ''
})

/** WCAG contrast of white text on an hsl() background. */
function contrastOnWhite(color: string) {
  const m = color.match(/hsl\((\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)%\s+(\d+(?:\.\d+)?)%\)/)!
  const [hh, s, l] = [Number(m[1]), Number(m[2]) / 100, Number(m[3]) / 100]
  const k = (n: number) => (n + hh / 30) % 12
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
  const L = 0.2126 * lin(f(0)) + 0.7152 * lin(f(8)) + 0.0722 * lin(f(4))
  return 1.05 / (L + 0.05)
}

const task = (name: string) => ({ name, title: `Task ${name}`, status: 'To Do', priority: 'No Priority', task_type: 'Bug', visibility: 'Company', modified: '2026-12-20 10:00:00', requested_by: 'emp@x.uz', assigned_to: 'dev@x.uz' })

describe('screen reader semantics', () => {
  it('avatar initials keep 4.5:1 contrast for every colour', async () => {
    const { avatarColor } = await import('@/lib/text')
    for (let hue = 0; hue < 360; hue += 5) expect(contrastOnWhite(avatarColor(hue)), `hue ${hue}`).toBeGreaterThanOrEqual(4.5)
  })

  it('the task list is a list of items, and selection is a checkbox', async () => {
    await bootAs('developer')
    const router = await testRouter()
    const { useTasks } = await import('@/stores/tasks')
    useTasks().upsert([task('FT-00090'), task('FT-00091')] as any)
    const TaskList = (await import('@/components/task/TaskList.vue')).default
    const w = mount(TaskList, { props: { names: ['FT-00090', 'FT-00091'], selected: ['FT-00091'] }, global: { plugins: [router] }, attachTo: document.body })
    await flushPromises()
    expect(w.find('[role=grid]').exists()).toBe(false)
    expect(w.findAll('[role=row]')).toHaveLength(0)
    expect(w.find('[role=list]').exists()).toBe(true)
    expect(w.findAll('[role=listitem][data-task]')).toHaveLength(2)
    const boxes = w.findAll('[role=checkbox]')
    expect(boxes.map((b) => b.attributes('aria-checked'))).toEqual(['false', 'true'])
  })

  it('menu options are announced as the arrow keys move', async () => {
    await bootAs('developer')
    const MenuList = (await import('@/components/ui/MenuList.vue')).default
    const w = mount(MenuList, { props: { options: [{ value: 'a', label: 'Alpha' }, { value: 'b', label: 'Beta' }] }, attachTo: document.body })
    await flushPromises()
    const list = w.find('[role=listbox]')
    const first = list.attributes('aria-activedescendant')
    expect(first && document.getElementById(first)?.textContent).toContain('Alpha')
    await w.trigger('keydown', { key: 'ArrowDown' })
    const second = list.attributes('aria-activedescendant')
    expect(second && document.getElementById(second)?.textContent).toContain('Beta')
  })

  it('a popover trigger says it opens a popup and whether it is open', async () => {
    await bootAs('developer')
    const Popover = (await import('@/components/ui/Popover.vue')).default
    const w = mount(Popover, { slots: { trigger: () => h('button', { type: 'button' }, 'Open'), default: () => h('p', 'inside') }, attachTo: document.body })
    await flushPromises()
    const btn = w.find('button')
    expect(btn.attributes('aria-haspopup')).toBeTruthy()
    expect(btn.attributes('aria-expanded')).toBe('false')
    await btn.trigger('click')
    await flushPromises()
    expect(btn.attributes('aria-expanded')).toBe('true')
  })

  it('project colours are named, not hex codes', async () => {
    await bootAs('developer')
    api.call.mockResolvedValue([])
    const ProjectDialog = (await import('@/components/layout/ProjectDialog.vue')).default
    mount(ProjectDialog, { props: { open: true }, attachTo: document.body })
    await flushPromises()
    const labels = [...document.querySelectorAll('[role=radio]')].map((r) => r.getAttribute('aria-label') || '')
    expect(labels.length).toBeGreaterThan(0)
    for (const l of labels) expect(l).not.toMatch(/^#/)
  })
})

describe('icon names', () => {
  it('every task type icon has a spoken name that is not its key', async () => {
    const { TYPE_ICONS, TYPE_ICON_LABELS } = await import('@/lib/typeIcons')
    for (const key of Object.keys(TYPE_ICONS)) {
      expect(TYPE_ICON_LABELS[key], key).toBeTruthy()
      expect(TYPE_ICON_LABELS[key]).not.toBe(key)
    }
  })
})
