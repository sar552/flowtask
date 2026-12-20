import { defineStore } from 'pinia'
import { ref } from 'vue'
import { call } from '@/lib/api'
import { onRealtime } from '@/lib/realtime'
import { useTasks } from './tasks'

/** Sidebar counters. Re-read (debounced) after any task change instead of polling. */
export const useCounts = defineStore('counts', () => {
  const c = ref<Record<string, number>>({})
  let timer: number | undefined

  async function load() {
    c.value = await call<Record<string, number>>('tasks.counts').catch(() => c.value)
  }
  function schedule() {
    window.clearTimeout(timer)
    timer = window.setTimeout(load, 1200)
  }
  // a timer push changes no counter
  onRealtime('flowtask', (msg: { kind?: string }) => msg?.kind !== 'timer' && schedule())
  useTasks().subscribe((_n, event) => event !== 'timeline' && schedule())

  return { c, load, schedule }
})
