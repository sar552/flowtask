import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { bootAs, deferred, fileOf, pasteEvent, png, stubBrowser, testRouter } from './helpers'

// Only the server calls are faked; composables, components and stores are the real ones.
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

const TASK = { doctype: 'FlowTask Task', docname: 'FT-00042' }
const saved = (name: string) => ({ name: 'F-' + name, file_name: name, file_url: '/private/files/' + name, file_size: 4 })

async function uploads() {
  await bootAs('requester', 'emp@x.uz')
  const { useUploads } = await import('@/lib/useUploads')
  let u!: ReturnType<typeof useUploads>
  const w = mount(defineComponent({ setup: () => ((u = useUploads()), () => h('div')) }))
  return { u, w }
}

describe('picking files', () => {
  it('keeps a refused type in the list with the reason instead of dropping it', async () => {
    const { u } = await uploads()
    u.add([fileOf('setup.exe'), fileOf('noext')])
    expect(u.items.value.map((i) => i.state)).toEqual(['invalid', 'invalid'])
    expect(u.items.value[0].error).toContain('EXE files cannot be attached')
    expect(u.items.value[1].error).toContain('Files without an extension cannot be attached')
  })

  it('refuses a file over the site limit and an empty file, with readable messages', async () => {
    const { u } = await uploads()
    u.add([fileOf('big.pdf', 'application/pdf', 11 * 1024 * 1024), fileOf('empty.txt', 'text/plain', 0)])
    expect(u.items.value[0].error).toBe('big.pdf is larger than 10 MB')
    expect(u.items.value[1].error).toBe('The file empty.txt is empty')
  })

  it('accepts phone photos, archives and office files', async () => {
    const { u } = await uploads()
    u.add(['IMG_0001.HEIC', 'arxiv.zip', 'hisobot.xlsx', 'шартнома 2.docx', 'shot.webp'].map((n) => fileOf(n)))
    expect(u.items.value.every((i) => i.state === 'queued')).toBe(true)
  })

  it('names pasted screenshots uniquely, even two in the same second', async () => {
    const { u } = await uploads()
    const ev = pasteEvent([png(), png()])
    expect(u.onPaste(ev as ClipboardEvent)).toBe(true)
    const names = u.items.value.map((i) => i.name)
    expect(names[0]).toMatch(/^screenshot-\d{8}-\d{6}\.png$/)
    expect(new Set(names).size).toBe(2)
  })

  it('leaves a plain-text paste alone', async () => {
    const { u } = await uploads()
    expect(u.onPaste(pasteEvent([]) as ClipboardEvent)).toBe(false)
    expect(u.items.value).toHaveLength(0)
  })
})

describe('uploading', () => {
  it('one failed file stays with its error; the others are uploaded and leave the list', async () => {
    const { u } = await uploads()
    api.upload.mockImplementation(async (file: File) => {
      if (file.name === 'b.png') throw new Error('No connection to the server')
      return saved(file.name)
    })
    u.add([png('a.png'), png('b.png'), png('c.png')])
    const done = await u.send(TASK)
    expect(done.map((f) => f.file_name).sort()).toEqual(['a.png', 'c.png'])
    expect(u.items.value).toHaveLength(1)
    expect(u.items.value[0]).toMatchObject({ name: 'b.png', state: 'failed', error: 'No connection to the server' })
  })

  it('retry sends the failed file again to the same document only', async () => {
    const { u } = await uploads()
    api.upload.mockRejectedValueOnce(new Error('timeout')).mockImplementation(async (file: File) => saved(file.name))
    u.add([png('b.png')])
    await u.send(TASK)
    expect(u.items.value[0].state).toBe('failed')
    const file = await u.retry(u.items.value[0])
    expect(file?.file_name).toBe('b.png')
    expect(api.upload).toHaveBeenCalledTimes(2)
    expect(api.upload.mock.calls[1][1]).toEqual(TASK)
    expect(u.items.value).toHaveLength(0)
  })

  it('shows progress and can cancel an upload that is running', async () => {
    const { u } = await uploads()
    let signal!: AbortSignal
    let progress!: (p: number) => void
    api.upload.mockImplementation((_f: File, _t: unknown, onProgress: (p: number) => void, s: AbortSignal) => {
      signal = s
      progress = onProgress
      return new Promise((_res, rej) => s.addEventListener('abort', () => rej(Object.assign(new Error('Upload cancelled'), { type: 'AbortError' }))))
    })
    u.add([png('slow.png')])
    const sending = u.send(TASK)
    await flushPromises()
    progress(40)
    expect(u.items.value[0]).toMatchObject({ state: 'uploading', pct: 40 })
    u.remove(u.items.value[0])
    expect(signal.aborted).toBe(true)
    expect(await sending).toEqual([])
    expect(u.items.value).toHaveLength(0)
  })

  it('never sends a refused file to the server', async () => {
    const { u } = await uploads()
    api.upload.mockImplementation(async (file: File) => saved(file.name))
    u.add([fileOf('virus.exe'), png('ok.png')])
    await u.send(TASK)
    expect(api.upload).toHaveBeenCalledTimes(1)
    expect(u.items.value.map((i) => i.name)).toEqual(['virus.exe'])
  })
})

describe('new request with files', () => {
  async function form() {
    await bootAs('requester', 'emp@x.uz')
    const RequestForm = (await import('@/components/task/RequestForm.vue')).default
    const router = await testRouter()
    const w = mount(RequestForm, { attachTo: document.body, global: { plugins: [router] } })
    await flushPromises()
    return w
  }
  const created = { name: 'FT-00042', title: 'Hisob-faktura', status: 'Inbox', users: {} }

  it('creates the task once, holds the announcement until the files are up, and keeps a failed file for retry', async () => {
    api.call.mockImplementation(async (method: string) => (method === 'tasks.create_task' ? created : { ok: true }))
    api.upload.mockRejectedValueOnce(new Error('No connection to the server')).mockImplementation(async (file: File) => saved(file.name))
    const w = await form()
    w.find('form').element.dispatchEvent(pasteEvent([png()]))
    await w.find('input[maxlength="240"]').setValue('Hisob-faktura chiqmayapti')
    await w.find('form').trigger('submit')
    await flushPromises()

    const create = api.call.mock.calls.find((c) => c[0] === 'tasks.create_task')!
    expect(create[1].values.defer_notify).toBe(1)
    expect(api.call).toHaveBeenCalledWith('tasks.notify_new_request', { name: 'FT-00042' })
    expect(w.text()).toContain('FT-00042')
    expect(w.text()).toContain('No connection to the server')

    await w.find('[data-test=retry]').trigger('click')
    await flushPromises()
    expect(api.upload).toHaveBeenCalledTimes(2)
    expect(api.upload.mock.calls[1][1]).toEqual({ doctype: 'FlowTask Task', docname: 'FT-00042' })
    expect(api.call.mock.calls.filter((c) => c[0] === 'tasks.create_task')).toHaveLength(1)
    expect(w.emitted('done')?.[0]).toEqual(['FT-00042'])
    w.unmount()
  })

  it('a file the server refuses keeps its reason without Retry, and the screen stays to say so', async () => {
    const { ApiError } = await import('@/lib/api')
    api.call.mockImplementation(async (method: string) => (method === 'tasks.create_task' ? created : { ok: true }))
    api.upload.mockRejectedValueOnce(new ApiError('scan.pdf could not be read. It may be damaged; try another file.', 'ValidationError', 417))
    const w = await form()
    w.find('form').element.dispatchEvent(pasteEvent([fileOf('scan.pdf', 'application/pdf')]))
    await w.find('input[maxlength="240"]').setValue('Skaner fayli')
    await w.find('form').trigger('submit')
    await flushPromises()

    expect(w.emitted('done')).toBeUndefined()
    expect(w.text()).toContain('FT-00042')
    expect(w.text()).toContain('scan.pdf could not be read')
    expect(w.find('[data-test=retry]').exists()).toBe(false)
    expect(api.upload).toHaveBeenCalledTimes(1)
    w.unmount()
  })

  it('keeps the text and the files when the request cannot be created', async () => {
    api.call.mockRejectedValue(new Error('No connection to the server'))
    const w = await form()
    w.find('form').element.dispatchEvent(pasteEvent([png()]))
    await w.find('input[maxlength="240"]').setValue('Printer ishlamayapti')
    await w.find('textarea').setValue('2-qavatdagi printer')
    await w.find('form').trigger('submit')
    await flushPromises()
    expect((w.find('input[maxlength="240"]').element as HTMLInputElement).value).toBe('Printer ishlamayapti')
    expect((w.find('textarea').element as HTMLTextAreaElement).value).toBe('2-qavatdagi printer')
    expect(w.find('img').exists()).toBe(true)
    expect(api.upload).not.toHaveBeenCalled()
    w.unmount()
  })

  it('a request without files is announced at once', async () => {
    api.call.mockResolvedValue(created)
    const w = await form()
    await w.find('input[maxlength="240"]').setValue('Parol')
    await w.find('form').trigger('submit')
    await flushPromises()
    const create = api.call.mock.calls.find((c) => c[0] === 'tasks.create_task')!
    expect(create[1].values.defer_notify).toBeFalsy()
    expect(api.call).not.toHaveBeenCalledWith('tasks.notify_new_request', expect.anything())
    w.unmount()
  })
})

describe('comment box', () => {
  async function composer(task = 'FT-00007', user = 'dev@x.uz') {
    await bootAs('developer', user)
    const Composer = (await import('@/components/task/Composer.vue')).default
    return mount(Composer, { props: { task, canInternal: true }, attachTo: document.body })
  }
  const internalBtn = (w: ReturnType<typeof mount>) => w.find('button[aria-pressed]')

  it('an internal note never shows up in the public comment box', async () => {
    const w = await composer()
    await internalBtn(w).trigger('click')
    await w.find('textarea').setValue('server paroli: ...')
    await internalBtn(w).trigger('click')
    expect((w.find('textarea').element as HTMLTextAreaElement).value).toBe('')
    w.unmount()
    const again = await composer()
    expect((again.find('textarea').element as HTMLTextAreaElement).value).toBe('')
    await internalBtn(again).trigger('click')
    expect((again.find('textarea').element as HTMLTextAreaElement).value).toBe('server paroli: ...')
    again.unmount()
  })

  it('switching a typed comment to internal takes the text along', async () => {
    const w = await composer()
    await w.find('textarea').setValue('bu ichki bo‘lsin')
    await internalBtn(w).trigger('click')
    expect((w.find('textarea').element as HTMLTextAreaElement).value).toBe('bu ichki bo‘lsin')
    await internalBtn(w).trigger('click')
    expect((w.find('textarea').element as HTMLTextAreaElement).value).toBe('')
    w.unmount()
  })

  it('drafts belong to one user and one task', async () => {
    const w = await composer('FT-00007', 'dev@x.uz')
    await w.find('textarea').setValue('qoralama')
    w.unmount()
    const other = await composer('FT-00007', 'boss@x.uz')
    expect((other.find('textarea').element as HTMLTextAreaElement).value).toBe('')
    other.unmount()
    const otherTask = await composer('FT-00008', 'dev@x.uz')
    expect((otherTask.find('textarea').element as HTMLTextAreaElement).value).toBe('')
    otherTask.unmount()
  })

  it('posts the note with its files; a failed file stays with Retry for that note', async () => {
    api.call.mockResolvedValue({ name: 'N-1' })
    api.upload.mockRejectedValueOnce(new Error('timeout')).mockImplementation(async (file: File) => saved(file.name))
    const w = await composer()
    await internalBtn(w).trigger('click')
    await w.find('textarea').setValue('log ilova')
    w.find('textarea').element.dispatchEvent(pasteEvent([png()]))
    await nextTick()
    await w.find('button.btn-primary, button[type=submit], [data-test=send]').trigger('click')
    await flushPromises()
    expect(api.call).toHaveBeenCalledWith('comments.add_comment', expect.objectContaining({ internal: 1 }))
    expect(api.upload.mock.calls[0][1]).toEqual({ doctype: 'FlowTask Internal Note', docname: 'N-1' })
    expect((w.find('textarea').element as HTMLTextAreaElement).value).toBe('')
    expect(w.text()).toContain('timeout')
    await w.find('[data-test=retry]').trigger('click')
    await flushPromises()
    expect(api.upload.mock.calls[1][1]).toEqual({ doctype: 'FlowTask Internal Note', docname: 'N-1' })
    expect(api.call.mock.calls.filter((c) => c[0] === 'comments.add_comment')).toHaveLength(1)
    w.unmount()
  })
})

describe('saving one task quickly twice', () => {
  it('sends the second change after the first, with the newer timestamp, and keeps both', async () => {
    await bootAs('developer')
    const { useTasks } = await import('@/stores/tasks')
    const store = useTasks()
    store.upsert([{ name: 'FT-1', title: 'A', priority: 'Low', status: 'To Do', modified: 't0' } as any])
    const first = deferred<any>()
    api.call.mockImplementation((method: string, args: any) => {
      if (method !== 'tasks.update_task') return Promise.resolve({})
      if (args.values.priority === 'High') return first.promise
      return Promise.resolve({ ...store.byName['FT-1'], ...args.values, modified: 't2', users: {} })
    })
    const a = store.update('FT-1', { priority: 'High' })
    const b = store.update('FT-1', { title: 'B' })
    await flushPromises()
    expect(api.call.mock.calls.filter((c) => c[0] === 'tasks.update_task')).toHaveLength(1)
    expect(store.byName['FT-1']).toMatchObject({ priority: 'High', title: 'B' })

    first.resolve({ name: 'FT-1', title: 'A', priority: 'High', status: 'To Do', modified: 't1', users: {} })
    await flushPromises()
    // the first answer does not wipe the second edit while it is still on its way
    const calls = api.call.mock.calls.filter((c) => c[0] === 'tasks.update_task')
    expect(calls).toHaveLength(2)
    expect(calls[1][1].modified).toBe('t1')
    await Promise.all([a, b])
    expect(store.byName['FT-1']).toMatchObject({ priority: 'High', title: 'B', modified: 't2' })
  })

  it('a refused change rolls back only its own field', async () => {
    await bootAs('developer')
    const { useTasks } = await import('@/stores/tasks')
    const store = useTasks()
    store.upsert([{ name: 'FT-2', title: 'A', priority: 'Low', status: 'To Do', modified: 't0' } as any])
    api.call.mockImplementation((method: string, args: any) => {
      if (args.values?.priority) return Promise.reject(new Error('You cannot change this field'))
      return Promise.resolve({ ...store.byName['FT-2'], ...args.values, modified: 't1', users: {} })
    })
    const a = store.update('FT-2', { priority: 'High' }).catch(() => undefined)
    const b = store.update('FT-2', { title: 'B' })
    await Promise.all([a, b])
    expect(store.byName['FT-2']).toMatchObject({ priority: 'Low', title: 'B' })
  })
})
