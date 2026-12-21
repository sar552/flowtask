import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { bootAs, stubBrowser, testRouter } from './helpers'

// Only the server calls and the microphone are faked; components and stores are the real ones.
const api = vi.hoisted(() => ({ call: vi.fn(), upload: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), call: api.call, upload: api.upload }))

/** A browser's MediaRecorder, reduced to what a recording needs: start, stop, the data and the end. */
class FakeRecorder {
  static isTypeSupported = (mime: string) => mime.startsWith('audio/webm')
  static last: FakeRecorder | null = null
  state = 'inactive'
  mimeType: string
  ondataavailable: ((e: { data: Blob }) => void) | null = null
  onstop: (() => void) | null = null
  constructor(
    public stream: unknown,
    opts: { mimeType?: string } = {},
  ) {
    this.mimeType = opts.mimeType || 'audio/webm'
    FakeRecorder.last = this
  }
  start() {
    this.state = 'recording'
  }
  stop() {
    this.state = 'inactive'
    this.ondataavailable?.({ data: new Blob(['voice'], { type: this.mimeType }) })
    this.onstop?.()
  }
}

let track: { stop: ReturnType<typeof vi.fn> }
let getUserMedia: ReturnType<typeof vi.fn>

function microphone(answer: 'ok' | 'denied' | 'none' | 'no-https' = 'ok') {
  track = { stop: vi.fn() }
  getUserMedia = vi.fn(async () => {
    if (answer === 'denied') throw new DOMException('Permission denied', 'NotAllowedError')
    if (answer === 'none') throw new DOMException('Requested device not found', 'NotFoundError')
    return { getTracks: () => [track] }
  })
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: answer === 'no-https' ? undefined : { getUserMedia } })
}

beforeAll(stubBrowser)
beforeEach(() => {
  ;(globalThis as any).MediaRecorder = FakeRecorder
  FakeRecorder.last = null
  microphone()
})
enableAutoUnmount(afterEach)
afterEach(() => {
  vi.useRealTimers()
  api.call.mockReset()
  api.upload.mockReset()
  document.body.innerHTML = ''
  localStorage.clear()
})

const byLabel = (label: string) => document.querySelector(`button[aria-label="${label}"]`) as HTMLButtonElement | null
const VOICE_NAME = /^Voice message \d\d-\d\d-\d\d\.webm$/

async function recorder() {
  await bootAs('requester', 'emp@x.uz')
  const VoiceRecorder = (await import('@/components/task/VoiceRecorder.vue')).default
  const w = mount(VoiceRecorder, { attachTo: document.body })
  const { useUI } = await import('@/stores/ui')
  return { w, ui: useUI() }
}

describe('voice recorder', () => {
  it('records, shows the running time, and hands over an audio file when stopped', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] })
    const { w } = await recorder()
    byLabel('Record a voice message')!.click()
    await flushPromises()
    expect(getUserMedia).toHaveBeenCalledWith({ audio: true })
    expect(FakeRecorder.last?.state).toBe('recording')
    expect(w.emitted('update:recording')?.at(-1)).toEqual([true])
    expect(w.find('[role=timer]').text()).toContain('0:00')

    vi.advanceTimersByTime(5000)
    await flushPromises()
    expect(w.find('[role=timer]').text()).toContain('0:05')

    byLabel('Stop and attach')!.click()
    await flushPromises()
    const file = w.emitted('recorded')![0][0] as File
    expect(file).toBeInstanceOf(File)
    expect(file.name).toMatch(VOICE_NAME)
    expect(file.type).toBe('audio/webm;codecs=opus')
    expect(file.size).toBeGreaterThan(0)
    expect(track.stop).toHaveBeenCalled()
    expect(w.emitted('update:recording')?.at(-1)).toEqual([false])
    expect(byLabel('Record a voice message')).not.toBeNull()
  })

  it('cancel throws the recording away and frees the microphone', async () => {
    const { w } = await recorder()
    byLabel('Record a voice message')!.click()
    await flushPromises()
    byLabel('Cancel recording')!.click()
    await flushPromises()
    expect(w.emitted('recorded')).toBeUndefined()
    expect(track.stop).toHaveBeenCalled()
    expect(byLabel('Record a voice message')).not.toBeNull()
  })

  it('a refused microphone says how to allow it', async () => {
    microphone('denied')
    const { w, ui } = await recorder()
    byLabel('Record a voice message')!.click()
    await flushPromises()
    expect(ui.toasts.map((t) => t.text).join(' ')).toContain('Microphone access was denied')
    expect(w.emitted('recorded')).toBeUndefined()
    expect(byLabel('Record a voice message')).not.toBeNull()
  })

  it('a computer without a microphone says so', async () => {
    microphone('none')
    const { ui } = await recorder()
    byLabel('Record a voice message')!.click()
    await flushPromises()
    expect(ui.toasts.map((t) => t.text).join(' ')).toContain('No microphone found')
  })

  it('a page without https explains why recording is not possible', async () => {
    microphone('no-https')
    const { ui } = await recorder()
    byLabel('Record a voice message')!.click()
    await flushPromises()
    expect(ui.toasts.map((t) => t.text).join(' ')).toContain('https')
  })

  it('closing the form while recording frees the microphone', async () => {
    const { w } = await recorder()
    byLabel('Record a voice message')!.click()
    await flushPromises()
    w.unmount()
    expect(track.stop).toHaveBeenCalled()
    expect(w.emitted('recorded')).toBeUndefined()
  })
})

describe('voice messages in requests, comments and files', () => {
  const saved = (name: string) => ({ name: 'F-1', file_name: name, file_url: '/private/files/' + name, file_size: 5 })

  it('an employee records a message: it waits in the list with a player and goes with the request', async () => {
    api.call.mockImplementation(async (method: string) => (method === 'tasks.create_task' ? { name: 'FT-00042', title: 'Hisobot', status: 'Inbox', users: {} } : { ok: true }))
    api.upload.mockImplementation(async (file: File) => saved(file.name))
    await bootAs('requester', 'emp@x.uz')
    const RequestForm = (await import('@/components/task/RequestForm.vue')).default
    const w = mount(RequestForm, { attachTo: document.body, global: { plugins: [await testRouter()] } })
    await flushPromises()

    byLabel('Record a voice message')!.click()
    await flushPromises()
    const send = () => w.findAll('button').find((b) => b.text() === 'Send request')!
    expect(send().attributes('disabled')).toBeDefined() // not while the microphone is on
    byLabel('Stop and attach')!.click()
    await flushPromises()
    const player = w.find('ul[aria-label="Files to attach"] audio')
    expect(player.exists()).toBe(true)
    expect(player.attributes('src')).toBe('blob:preview')

    await w.find('input[maxlength="240"]').setValue('Hisobot sahifasi sekin ochilyapti')
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(api.upload).toHaveBeenCalledTimes(1)
    expect((api.upload.mock.calls[0][0] as File).name).toMatch(VOICE_NAME)
    expect(api.upload.mock.calls[0][1]).toEqual({ doctype: 'FlowTask Task', docname: 'FT-00042' })
  })

  it('a developer sends a comment that is only a voice message', async () => {
    api.call.mockImplementation(async (method: string) => (method === 'comments.add_comment' ? { name: 'C-0001' } : {}))
    api.upload.mockImplementation(async (file: File) => saved(file.name))
    await bootAs('developer', 'dev@x.uz')
    const Composer = (await import('@/components/task/Composer.vue')).default
    const w = mount(Composer, { props: { task: 'FT-00007', canInternal: true }, attachTo: document.body })
    byLabel('Record a voice message')!.click()
    await flushPromises()
    byLabel('Stop and attach')!.click()
    await flushPromises()
    await w.find('[data-test=send]').trigger('click')
    await flushPromises()
    expect(api.call).toHaveBeenCalledWith('comments.add_comment', expect.objectContaining({ task: 'FT-00007', content: '', files: 1 }))
    expect(api.upload.mock.calls[0][1]).toEqual({ doctype: 'FlowTask Comment', docname: 'C-0001' })
  })

  it('the developer New task dialog has the voice button too', async () => {
    await bootAs('developer', 'dev@x.uz')
    api.call.mockResolvedValue([])
    const QuickCreate = (await import('@/components/task/QuickCreate.vue')).default
    mount(QuickCreate, { attachTo: document.body, global: { plugins: [await testRouter()], stubs: { teleport: true } } })
    const { useUI } = await import('@/stores/ui')
    useUI().openCreate()
    await flushPromises()
    expect(byLabel('Record a voice message')).not.toBeNull()
  })

  it('an attached voice message plays in place and can still be downloaded', async () => {
    await bootAs('developer', 'dev@x.uz')
    const Attachments = (await import('@/components/task/Attachments.vue')).default
    const file = { name: 'F-9', file_name: 'Ovozli xabar 13-42-05.webm', file_url: '/private/files/Ovozli%20xabar.webm', file_size: 48000, is_image: false }
    const w = mount(Attachments, { props: { files: [file], doctype: 'FlowTask Task', docname: 'FT-00001' } })
    const audio = w.find('audio')
    expect(audio.exists()).toBe(true)
    expect(audio.attributes('src')).toBe(file.file_url)
    expect(audio.attributes('controls')).toBeDefined()
    expect(w.find(`a[download="${file.file_name}"]`).exists()).toBe(true)
    expect(w.text()).toContain(file.file_name)
  })
})
