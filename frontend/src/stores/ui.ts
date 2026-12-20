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

export const useUI = defineStore('ui', () => {
  const quickCreate = ref<{ open: boolean; defaults: Partial<Task> }>({ open: false, defaults: {} })
  const palette = ref(false)
  const help = ref(false)
  const notifications = ref(false)
  const mobileMenu = ref(false)
  const toasts = ref<Toast[]>([])
  const prompt = ref<Prompt | null>(null)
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
    return new Promise((resolve) => {
      prompt.value = { ...p, resolve: (v) => ((prompt.value = null), resolve(v)) }
    })
  }

  return { quickCreate, palette, help, notifications, mobileMenu, toasts, prompt, toast, dismiss, error, openCreate, ask }
})
