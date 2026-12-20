import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { call } from '@/lib/api'
import { toMoment } from '@/lib/dates'

interface Entry {
  name: string
  task: string
  task_title: string
  started_at: string
}

/** The running timer lives on the server; the clock below only redraws, it never saves. */
export const useTimer = defineStore('timer', () => {
  const entry = ref<Entry | null>(null)
  const now = ref(Date.now())
  const busy = ref(false)
  let tick: number | undefined

  const seconds = computed(() => (entry.value ? (now.value - toMoment(entry.value.started_at).getTime()) / 1000 : 0))

  function startClock() {
    window.clearInterval(tick)
    if (entry.value) tick = window.setInterval(() => (now.value = Date.now()), 1000)
  }

  async function load() {
    const res = await call<{ entry: Entry | null }>('time.get_timer').catch(() => ({ entry: null }))
    entry.value = res.entry
    startClock()
  }

  async function start(task: string) {
    busy.value = true
    try {
      const res = await call<{ entry: Entry | null }>('time.start_timer', { task })
      entry.value = res.entry
      startClock()
    } finally {
      busy.value = false
    }
  }

  async function stop() {
    busy.value = true
    try {
      await call('time.stop_timer')
      entry.value = null
      startClock()
    } finally {
      busy.value = false
    }
  }

  return { entry, seconds, busy, load, start, stop }
})
