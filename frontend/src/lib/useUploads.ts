import { computed, onBeforeUnmount, reactive, ref } from 'vue'
import { ApiError, call, refreshSession, sessionEnded, upload } from '@/lib/api'
import { getBoot } from '@/lib/boot'
import { __ } from '@/lib/i18n'
import { isAudio } from '@/lib/text'
import type { FileInfo } from '@/lib/types'

/** failed: did not reach the server, Retry may help; rejected: the server refused the file, Retry would not. */
export type UploadState = 'queued' | 'uploading' | 'failed' | 'invalid' | 'rejected'
export interface UploadTarget {
  doctype: string
  docname: string
}
export interface UploadItem {
  id: number
  file: File
  name: string
  size: number
  /** object URL for an image preview before upload */
  preview: string | null
  /** object URL to listen to a voice message before upload */
  audio: string | null
  state: UploadState
  pct: number
  error: string
  /** where the file goes; set once its task or comment exists */
  target: UploadTarget | null
}

const PARALLEL = 3
const PREVIEWABLE = /^image\/(png|jpe?g|webp|gif)$/
const MIME_EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' }
let seq = 0

export function extensionOf(name: string): string {
  const m = /\.([^./\\]+)$/.exec(name)
  return m ? m[1].toLowerCase() : ''
}

/** Why the site would refuse this file, or '' when it is fine. Same rules as the server. */
export function refusal(file: File, name = file.name): string {
  const { extensions, max_size } = getBoot().files || { extensions: [], max_size: 0 }
  const ext = extensionOf(name)
  if (!extensions.includes(ext)) {
    const label = ext ? __('{0} files', ext.toUpperCase()) : __('Files without an extension')
    return __('{0} cannot be attached. Allowed: {1}', label, extensions.map((e) => e.toUpperCase()).join(', '))
  }
  if (!file.size) return __('The file {0} is empty', name)
  if (max_size && file.size > max_size) return __('{0} is larger than {1} MB', name, Math.round(max_size / 1048576))
  return ''
}

/** The `accept` list for file inputs: what the site takes, plus image/* so phones offer the gallery and camera. */
export function acceptList(): string {
  const exts = getBoot().files?.extensions || []
  return ['image/*', ...exts.map((e) => '.' + e)].join(',')
}

function stamp(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

/**
 * Files picked, dropped or pasted, and their uploads. A refused file stays in the list with the
 * reason; a failed upload stays with its error and can be retried; a finished one leaves the list.
 * Nothing here creates documents: `send` uploads to a task or comment that already exists.
 */
export function useUploads() {
  const items = ref<UploadItem[]>([])
  const controllers = new Map<number, AbortController>()

  function uniqueName(base: string, ext: string) {
    const taken = new Set(items.value.map((i) => i.name))
    let name = `${base}.${ext}`
    for (let n = 2; taken.has(name); n++) name = `${base}-${n}.${ext}`
    return name
  }

  function add(list: FileList | File[] | null | undefined): UploadItem[] {
    const added: UploadItem[] = []
    for (const original of Array.from(list || [])) {
      // a pasted screenshot arrives as "image.png" or with no name at all
      const pasted = !original.name || /^image\.(png|jpe?g|gif|webp)$/i.test(original.name)
      const name = pasted ? uniqueName(`screenshot-${stamp()}`, MIME_EXT[original.type] || extensionOf(original.name) || 'png') : original.name
      const file = name === original.name ? original : new File([original], name, { type: original.type || 'image/png' })
      const error = refusal(file, name)
      const item = reactive<UploadItem>({
        id: ++seq,
        file,
        name,
        size: file.size,
        preview: !error && PREVIEWABLE.test(file.type) ? URL.createObjectURL(file) : null,
        audio: !error && isAudio(name) ? URL.createObjectURL(file) : null,
        state: error ? 'invalid' : 'queued',
        pct: 0,
        error,
        target: null,
      }) as UploadItem
      items.value.push(item)
      added.push(item)
    }
    return added
  }

  function forget(item: UploadItem) {
    if (item.preview) URL.revokeObjectURL(item.preview)
    if (item.audio) URL.revokeObjectURL(item.audio)
    items.value = items.value.filter((i) => i.id !== item.id)
  }

  /** Removes a file from the list; a running upload is cancelled. */
  function remove(item: UploadItem) {
    controllers.get(item.id)?.abort()
    forget(item)
  }

  function clear() {
    controllers.forEach((c) => c.abort())
    items.value.forEach((i) => [i.preview, i.audio].forEach((u) => u && URL.revokeObjectURL(u)))
    items.value = []
  }

  /** For `<input type="file">`; the input is reset so the same file can be picked again. */
  function pick(e: Event) {
    const el = e.target as HTMLInputElement
    add(el.files)
    el.value = ''
  }

  /** Takes files from the clipboard and returns true; a plain-text paste is left alone. */
  function onPaste(e: ClipboardEvent): boolean {
    const list = Array.from(e.clipboardData?.files || [])
    if (!list.length) return false
    e.preventDefault()
    add(list)
    return true
  }

  function onDrop(e: DragEvent) {
    if (e.dataTransfer?.files?.length) add(e.dataTransfer.files)
  }

  async function uploadOne(item: UploadItem): Promise<FileInfo | null> {
    if (!item.target || item.state === 'invalid') return null
    const controller = new AbortController()
    controllers.set(item.id, controller)
    item.state = 'uploading'
    item.pct = 0
    item.error = ''
    try {
      const file = await upload(item.file, item.target, (p) => (item.pct = p), controller.signal)
      forget(item)
      return file
    } catch (e: any) {
      if (controller.signal.aborted) return null
      item.state = refused(e) ? 'rejected' : 'failed'
      item.error = e?.message || __('{0} could not be uploaded', item.name)
      return null
    } finally {
      controllers.delete(item.id)
    }
  }

  /** Uploads every file not yet sent to `target`, a few at a time. Returns the saved files. */
  async function send(target: UploadTarget): Promise<FileInfo[]> {
    const todo = items.value.filter((i) => i.state === 'queued' && !i.target)
    todo.forEach((i) => (i.target = { ...target }))
    const done: FileInfo[] = []
    let next = 0
    async function worker() {
      while (next < todo.length) {
        const item = todo[next++]
        if (!items.value.some((i) => i.id === item.id)) continue // removed meanwhile
        const file = await uploadOne(item)
        if (file) done.push(file)
      }
    }
    await Promise.all(Array.from({ length: Math.min(PARALLEL, todo.length) }, worker))
    return done
  }

  /** Sends a failed file again, to the document it was meant for. */
  /** Retry after a sign-in in another tab first picks up the new session. */
  async function retry(item: UploadItem) {
    if (sessionEnded.value && !(await refreshSession())) {
      item.error = __('Your session has ended. Sign in again, then press Retry.')
      return
    }
    return uploadOne(item)
  }

  const queued = computed(() => items.value.filter((i) => i.state === 'queued' && !i.target))
  const failed = computed(() => items.value.filter((i) => i.state === 'failed'))
  const rejected = computed(() => items.value.filter((i) => i.state === 'rejected'))
  const busy = computed(() => items.value.some((i) => i.state === 'uploading'))

  onBeforeUnmount(clear)
  return { items, queued, failed, rejected, busy, add, remove, clear, pick, onPaste, onDrop, send, retry }
}

export type Uploads = ReturnType<typeof useUploads>

/** The server looked at the file and said no (type, size, damaged content, no access): sending it again gives the same answer. */
function refused(e: unknown): boolean {
  const status = (e as ApiError | undefined)?.status
  return e instanceof ApiError && (status === 403 || status === 413 || status === 415 || status === 417)
}

/**
 * A new task with files: the task is created once, then its files go up. The announcement to the
 * developers waits for the files (the server sweeps it up after a few minutes if the page closes).
 * Submitting again after a failed file never creates a second task.
 */
export function useCreateWithFiles(uploads: Uploads) {
  const created = ref<string | null>(null)

  async function submit(create: (deferNotify: boolean) => Promise<{ name: string }>) {
    if (!created.value) {
      const deferring = uploads.queued.value.length > 0
      const task = await create(deferring)
      created.value = task.name
      await uploads.send({ doctype: 'FlowTask Task', docname: task.name })
      if (deferring) await call('tasks.notify_new_request', { name: task.name }).catch(() => undefined)
    }
    return { name: created.value!, failed: uploads.failed.value.length + uploads.rejected.value.length }
  }

  function reset() {
    created.value = null
    uploads.clear()
  }
  return { created, submit, reset }
}
