import { vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'

export const EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'heic', 'heif', 'pdf', 'txt', 'csv', 'xlsx', 'docx', 'zip', 'webm', 'ogg', 'm4a', 'mp3', 'wav']

/** Puts a boot block in the page and loads it, as the server does for /flowtask. */
export async function bootAs(level: string, user = 'dev@x.uz', extra: Record<string, unknown> = {}) {
  vi.resetModules()
  document.getElementById('flowtask-boot')?.remove()
  const el = document.createElement('script')
  el.id = 'flowtask-boot'
  el.type = 'application/json'
  el.textContent = JSON.stringify({
    user: { name: user, full_name: 'Test User', image: null, email: user, level, desk: 0 },
    lang: 'en',
    messages: {},
    prefs: { theme: 'System', sidebar_collapsed: 0 },
    settings: { workspace_name: 'Workspace', requester_can_cancel: 1, send_email_notifications: 0 },
    task_types: [],
    files: { max_size: 10 * 1024 * 1024, extensions: EXTENSIONS },
    timezone: 'Asia/Tashkent',
    server_now: '2026-12-20 12:00:00',
    csrf_token: 'x',
    site_name: 'test',
    socketio_port: null,
    dev_server: 0,
    ...extra,
  })
  document.body.appendChild(el)
  const { loadBoot } = await import('@/lib/boot')
  await loadBoot()
  setActivePinia(createPinia())
}

export async function testRouter() {
  const blank = { render: () => null }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/projects/:name', name: 'project', component: blank },
      { path: '/task/:name', name: 'task', component: blank },
      { path: '/:p(.*)*', name: 'any', component: blank },
    ],
  })
  await router.push('/')
  return router
}

export function png(name = '', bytes = 4) {
  return new File([new Uint8Array(bytes).fill(137)], name, { type: 'image/png' })
}

export function fileOf(name: string, type = 'application/octet-stream', bytes = 4) {
  return new File([new Uint8Array(bytes).fill(1)], name, { type })
}

export function pasteEvent(files: File[]) {
  const ev = new Event('paste', { bubbles: true, cancelable: true })
  Object.defineProperty(ev, 'clipboardData', { value: { files } })
  return ev
}

/** A promise with its resolve/reject handles, to hold a fake server call open. */
export function deferred<T = unknown>() {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((res, rej) => ((resolve = res), (reject = rej)))
  return { promise, resolve, reject }
}

export function stubBrowser() {
  window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }) as any
  URL.createObjectURL = vi.fn(() => 'blob:preview')
  URL.revokeObjectURL = vi.fn()
  Element.prototype.scrollIntoView = vi.fn()
  // jsdom has no CSS namespace; every browser FlowTask supports has CSS.escape.
  if (!(globalThis as any).CSS?.escape)
    (globalThis as any).CSS = { ...(globalThis as any).CSS, escape: (s: string) => String(s).replace(/[^\w-]/g, (c) => `\\${c}`) }
  ;(globalThis as any).ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  observers.length = 0
  ;(globalThis as any).IntersectionObserver = class {
    root: Element | null
    targets: Element[] = []
    constructor(public cb: IntersectionObserverCallback, opts: IntersectionObserverInit = {}) {
      this.root = (opts.root as Element) ?? null
      observers.push(this)
    }
    observe(el: Element) { this.targets.push(el) }
    unobserve(el: Element) { this.targets = this.targets.filter((t) => t !== el) }
    disconnect() { this.targets = [] }
    takeRecords() { return [] }
    /** Test hook: tell the observer its target is now on screen (or not). */
    fire(isIntersecting = true) {
      this.cb(this.targets.map((target) => ({ isIntersecting, target }) as IntersectionObserverEntry), this as any)
    }
  }
}

/** IntersectionObservers created since stubBrowser ran, newest last. */
export const observers: any[] = []
