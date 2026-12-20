import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { bootAs, pasteEvent, png, stubBrowser } from './helpers'

// F-28: counts read right in English, and a comment that is only files is labelled in the reader's language.
const api = vi.hoisted(() => ({ call: vi.fn(), upload: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), call: api.call, upload: api.upload }))

beforeAll(stubBrowser)
enableAutoUnmount(afterEach)
afterEach(() => {
  api.call.mockReset()
  api.upload.mockReset()
  document.body.innerHTML = ''
  localStorage.clear()
})

describe('counts', () => {
  it('one and many, with more placeholders after the number', async () => {
    await bootAs('developer')
    const { count } = await import('@/lib/i18n')
    expect(count(1, '{0} task updated', '{0} tasks updated')).toBe('1 task updated')
    expect(count(3, '{0} task updated', '{0} tasks updated')).toBe('3 tasks updated')
    expect(count(1, 'Attaching {0} file to {1}', 'Attaching {0} files to {1}', 'FT-00001')).toBe('Attaching 1 file to FT-00001')
  })
})

describe('a comment that is only files', () => {
  it('is sent without text, telling the server files follow', async () => {
    await bootAs('developer')
    api.call.mockResolvedValue({ name: 'C-1' })
    api.upload.mockImplementation(async (file: File) => ({ name: 'F-1', file_name: file.name, file_url: '/private/files/' + file.name, file_size: 4 }))
    const Composer = (await import('@/components/task/Composer.vue')).default
    const w = mount(Composer, { props: { task: 'FT-00007', canInternal: true }, attachTo: document.body })
    w.find('textarea').element.dispatchEvent(pasteEvent([png('screen.png')]))
    await nextTick()
    await w.find('[data-test=send]').trigger('click')
    await flushPromises()
    const sent = api.call.mock.calls.find((c) => c[0] === 'comments.add_comment')!
    expect(sent[1].content).toBe('')
    expect(sent[1].files).toBe(1)
  })

  it('is labelled with the number of files when shown', async () => {
    await bootAs('developer')
    const files = (n: number) => Array.from({ length: n }, (_, i) => ({ name: 'F-' + i, file_name: `s${i}.png`, file_url: `/private/files/s${i}.png`, file_size: 4, is_image: 1 }))
    api.call.mockImplementation(async (method: string) => {
      if (method === 'comments.timeline')
        return {
          items: [
            { kind: 'comment', name: 'C-1', owner: 'emp@x.uz', creation: '2026-12-20 10:00:00', content: '', files: files(1) },
            { kind: 'comment', name: 'C-2', owner: 'emp@x.uz', creation: '2026-12-20 10:01:00', content: '', files: files(2) },
          ],
          users: {},
        }
      return []
    })
    const Timeline = (await import('@/components/task/Timeline.vue')).default
    const w = mount(Timeline, { props: { task: 'FT-00007' }, attachTo: document.body })
    await flushPromises()
    expect(w.text()).toContain('Attached 1 file')
    expect(w.text()).toContain('Attached 2 files')
  })
})
