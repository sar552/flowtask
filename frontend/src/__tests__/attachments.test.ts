import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { bootAs, testRouter } from './helpers'

// Only the server calls are faked; the components and stores are the real ones.
const api = vi.hoisted(() => ({
  call: vi.fn(),
  upload: vi.fn(),
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), call: api.call, upload: api.upload }))

function screenshot(name = '') {
  return new File([new Uint8Array([137, 80, 78, 71])], name, { type: 'image/png' })
}

function pasteEvent(files: File[]) {
  const ev = new Event('paste', { bubbles: true, cancelable: true })
  Object.defineProperty(ev, 'clipboardData', { value: { files } })
  return ev
}

beforeAll(() => {
  window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }) as any
  URL.createObjectURL = vi.fn(() => 'blob:preview')
  URL.revokeObjectURL = vi.fn()
})

enableAutoUnmount(afterEach)
afterEach(() => {
  api.call.mockReset()
  api.upload.mockReset()
  document.body.innerHTML = ''
})

describe('attachments panel', () => {
  it('drops the "uploading" card once the upload has finished', async () => {
    await bootAs('developer')
    const Attachments = (await import('@/components/task/Attachments.vue')).default
    let finish!: () => void
    const saved = { name: 'F1', file_name: 'plan.png', file_url: '/private/files/plan.png', file_size: 4 }
    api.upload.mockImplementation(() => new Promise((resolve) => (finish = () => resolve(saved))))
    const w = mount(Attachments, { props: { files: [], doctype: 'FlowTask Task', docname: 'FT-00001', canUpload: true } })

    const sending = (w.vm as any).send([screenshot('plan.png')])
    await flushPromises()
    expect(w.text()).toContain('plan.png')

    finish()
    await sending
    await flushPromises()
    expect(w.text()).not.toContain('plan.png')
    expect(w.emitted('changed')).toHaveLength(1)
  })
})

describe('new task dialog for developers', () => {
  async function openDialog() {
    await bootAs('developer')
    const QuickCreate = (await import('@/components/task/QuickCreate.vue')).default
    const { useUI } = await import('@/stores/ui')
    const router = await testRouter()
    const w = mount(QuickCreate, { attachTo: document.body, global: { plugins: [router], stubs: { teleport: true } } })
    useUI().openCreate()
    await flushPromises()
    return w
  }

  it('takes a pasted screenshot and attaches it to the new task', async () => {
    api.call.mockImplementation(async (method: string) =>
      method === 'tasks.create_task' ? { name: 'FT-00009', title: 'Fix the header', status: 'To Do', users: {} } : [],
    )
    api.upload.mockResolvedValue({ name: 'f1', file_name: 'screenshot.png', file_url: '/private/files/x.png', file_size: 4 })
    const w = await openDialog()

    expect(w.find('form input[type=file]').exists()).toBe(true)
    w.find('form').element.dispatchEvent(pasteEvent([screenshot()]))
    await flushPromises()
    expect(w.find('form img').exists()).toBe(true)

    await w.find('input[maxlength="240"]').setValue('Fix the header')
    await w.find('form').trigger('submit')
    await flushPromises()

    expect(api.upload).toHaveBeenCalledTimes(1)
    const [file, target] = api.upload.mock.calls[0]
    expect((file as File).type).toBe('image/png')
    expect((file as File).name).toMatch(/\.png$/)
    expect(target).toEqual({ doctype: 'FlowTask Task', docname: 'FT-00009' })
    w.unmount()
  })

  it('does not upload anything when no file was added', async () => {
    api.call.mockImplementation(async (method: string) =>
      method === 'tasks.create_task' ? { name: 'FT-00010', title: 'Plain', status: 'To Do', users: {} } : [],
    )
    const w = await openDialog()
    await w.find('input[maxlength="240"]').setValue('Plain')
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(api.call).toHaveBeenCalledWith('tasks.create_task', expect.anything())
    expect(api.upload).not.toHaveBeenCalled()
    w.unmount()
  })
})
