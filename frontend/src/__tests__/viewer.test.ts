import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { bootAs, stubBrowser } from './helpers'

const api = vi.hoisted(() => ({ call: vi.fn(), upload: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), call: api.call, upload: api.upload }))

beforeAll(stubBrowser)
// every test mounts its own viewer; an old one left mounted would still answer the keys
enableAutoUnmount(afterEach)
afterEach(() => (document.body.innerHTML = ''))

const IMAGES = [
  { url: '/private/files/bir.png', name: 'bir.png' },
  { url: '/private/files/ikki.jpg', name: 'ikki.jpg' },
  { url: '/private/files/uch.webp', name: 'uch.webp' },
]
const key = (k: string) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))

async function viewer() {
  await bootAs('developer')
  const ImageViewer = (await import('@/components/ui/ImageViewer.vue')).default
  const { useUI } = await import('@/stores/ui')
  const ui = useUI()
  const w = mount(ImageViewer, { attachTo: document.body, global: { stubs: { teleport: true } } })
  ui.openImages(IMAGES, 1)
  await flushPromises()
  return { w, ui }
}
const img = (w: ReturnType<typeof mount>) => w.find('[data-viewer] img.viewer-image')

describe('picture viewer', () => {
  it('opens on the chosen picture with its name, place in the set and a download of the original', async () => {
    const { w } = await viewer()
    expect(img(w).attributes('src')).toBe('/private/files/ikki.jpg')
    expect(w.text()).toContain('ikki.jpg')
    expect(w.text()).toContain('2 / 3')
    const download = w.find('a[download]')
    expect(download.attributes('href')).toBe('/private/files/ikki.jpg')
    expect(download.attributes('download')).toBe('ikki.jpg')
  })

  it('walks the set with the arrow keys and buttons and stops at the ends', async () => {
    const { w, ui } = await viewer()
    key('ArrowRight')
    await flushPromises()
    expect(img(w).attributes('src')).toBe('/private/files/uch.webp')
    key('ArrowRight')
    expect(ui.viewer?.index).toBe(2)
    await w.find('[data-test=prev]').trigger('click')
    await w.find('[data-test=prev]').trigger('click')
    expect(ui.viewer?.index).toBe(0)
    expect(w.find('[data-test=prev]').attributes('disabled')).toBeDefined()
  })

  it('zooms in and out, resets, and starts fresh on the next picture', async () => {
    const { w } = await viewer()
    await w.find('[data-test=zoom-in]').trigger('click')
    expect(img(w).attributes('style')).toContain('scale(1.5)')
    key('+')
    await flushPromises()
    expect(img(w).attributes('style')).toContain('scale(2.25)')
    key('-')
    await flushPromises()
    expect(img(w).attributes('style')).toContain('scale(1.5)')
    key('0')
    await flushPromises()
    expect(img(w).attributes('style')).toContain('scale(1)')
    await w.find('[data-test=zoom-in]').trigger('click')
    key('ArrowRight')
    await flushPromises()
    expect(img(w).attributes('style')).toContain('scale(1)')
  })

  it('Escape closes the viewer and nothing behind it', async () => {
    const behind = vi.fn()
    window.addEventListener('keydown', behind)
    const { w, ui } = await viewer()
    key('Escape')
    await flushPromises()
    expect(ui.viewer).toBeNull()
    expect(w.find('[data-viewer]').exists()).toBe(false)
    expect(behind).not.toHaveBeenCalled()
    window.removeEventListener('keydown', behind)
  })

  it('pinching with two fingers zooms', async () => {
    const { w } = await viewer()
    const stage = w.find('[data-test=stage]')
    const pointer = (type: string, id: number, x: number) => {
      const ev = new Event(type, { bubbles: true }) as any
      Object.assign(ev, { pointerId: id, clientX: x, clientY: 100, button: 0 })
      stage.element.dispatchEvent(ev)
    }
    pointer('pointerdown', 1, 100)
    pointer('pointerdown', 2, 200)
    pointer('pointermove', 2, 300)
    await flushPromises()
    expect(img(w).attributes('style')).toContain('scale(2)')
    pointer('pointerup', 1, 100)
    pointer('pointerup', 2, 300)
  })
})

describe('attachment thumbnails', () => {
  it('a picture opens the viewer with the task pictures; other files stay links', async () => {
    await bootAs('developer')
    const Attachments = (await import('@/components/task/Attachments.vue')).default
    const { useUI } = await import('@/stores/ui')
    const files = [
      { name: 'F1', file_name: 'ekran.png', file_url: '/private/files/ekran.png', is_image: true },
      { name: 'F2', file_name: 'hisobot.pdf', file_url: '/private/files/hisobot.pdf', is_image: false },
      { name: 'F3', file_name: 'IMG_1.HEIC', file_url: '/private/files/IMG_1.HEIC', is_image: false },
      { name: 'F4', file_name: 'xato.jpg', file_url: '/private/files/xato.jpg', is_image: true },
    ]
    const w = mount(Attachments, { props: { files, doctype: 'FlowTask Task', docname: 'FT-1' } })
    await w.findAll('button[aria-label^="View"]')[1].trigger('click')
    expect(useUI().viewer).toEqual({ images: [{ url: '/private/files/ekran.png', name: 'ekran.png' }, { url: '/private/files/xato.jpg', name: 'xato.jpg' }], index: 1 })
    expect(w.find('a[href="/private/files/hisobot.pdf"]').exists()).toBe(true)
    expect(w.find('a[href="/private/files/IMG_1.HEIC"]').exists()).toBe(true)
  })

  it('shows delete only where the server allows it', async () => {
    await bootAs('developer')
    const Attachments = (await import('@/components/task/Attachments.vue')).default
    const files = [
      { name: 'F1', file_name: 'mine.png', file_url: '/f/mine.png', is_image: true, can_delete: true },
      { name: 'F2', file_name: 'theirs.png', file_url: '/f/theirs.png', is_image: true, can_delete: false },
    ]
    const w = mount(Attachments, { props: { files, doctype: 'FlowTask Task', docname: 'FT-1', canDelete: () => true } })
    expect(w.find('button[aria-label="Delete mine.png"]').exists()).toBe(true)
    expect(w.find('button[aria-label="Delete theirs.png"]').exists()).toBe(false)
  })
})
