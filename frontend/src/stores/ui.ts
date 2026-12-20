import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { Task } from '@/lib/types'

export interface Toast {
  id: number
  text: string
  kind: 'info' | 'error' | 'success'
  action?: { label: string; run: () => void }
}

export interface Prompt {
  title: string
  text?: string
  placeholder?: string
  confirmLabel: string
  danger?: boolean
  needText?: boolean
  resolve: (value: string | null) => void
}

export interface ViewerImage {
  url: string
  name: string
}

export const useUI = defineStore('ui', () => {
  const quickCreate = ref<{ open: boolean; defaults: Partial<Task> }>({ open: false, defaults: {} })
  const palette = ref(false)
  const help = ref(false)
  const notifications = ref(false)
  const mobileMenu = ref(false)
  const toasts = ref<Toast[]>([])
  const prompt = ref<Prompt | null>(null)
  const viewer = ref<{ images: ViewerImage[]; index: number } | null>(null)
  let seq = 0

  function toast(text: string, kind: Toast['kind'] = 'info', action?: Toast['action'], ms = 4000) {
    const id = ++seq
    toasts.value.push({ id, text, kind, action })
    window.setTimeout(() => dismiss(id), action ? 6000 : ms)
    return id
  }
  function dismiss(id: number) {
    toasts.value = toasts.value.filter((t) => t.id !== id)
  }
  function error(e: unknown) {
    const text = e instanceof Error ? e.message : String(e)
    toast(text, 'error', undefined, 6000)
  }
  function openCreate(defaults: Partial<Task> = {}) {
    quickCreate.value = { open: true, defaults }
  }
  /** In-page confirmation / reason dialog; resolves to the text (or '') or null when cancelled. */
  function ask(p: Omit<Prompt, 'resolve'>): Promise<string | null> {
    // Only one question at a time: an older one counts as answered "no" so its caller moves on.
    prompt.value?.resolve(null)
    return new Promise((resolve) => {
      prompt.value = { ...p, resolve: (v) => ((prompt.value = null), resolve(v)) }
    })
  }

  /** Opens the full-screen picture viewer on one image of a set (prev/next walks the set). */
  function openImages(images: ViewerImage[], index = 0) {
    if (images.length) viewer.value = { images, index: Math.min(Math.max(index, 0), images.length - 1) }
  }

  return { quickCreate, palette, help, notifications, mobileMenu, toasts, prompt, viewer, toast, dismiss, error, openCreate, ask, openImages }
})
