import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { call } from '@/lib/api'
import { toMoment } from '@/lib/dates'
import { onRealtime } from '@/lib/realtime'

interface Entry {
  name: string
  task: string
  task_title: string
  started_at: string
}
/** A stopped entry that ran longer than a day: the user checks it (A-04). */
export interface ReviewEntry extends Entry {
  ended_at: string
  minutes: number
}
type TimerState = { entry: Entry | null; review?: ReviewEntry[] }

/** The running timer lives on the server; the clock below only redraws, it never saves. */
export const useTimer = defineStore('timer', () => {
  const entry = ref<Entry | null>(null)
  const review = ref<ReviewEntry[]>([])
  const now = ref(Date.now())
  const busy = ref(false)
  let tick: number | undefined

  const seconds = computed(() => (entry.value ? (now.value - toMoment(entry.value.started_at).getTime()) / 1000 : 0))

  function startClock() {
    window.clearInterval(tick)
    if (entry.value) tick = window.setInterval(() => (now.value = Date.now()), 1000)
  }

  function apply(res: TimerState) {
    entry.value = res.entry
    if (res.review) review.value = res.review
    startClock()
  }

  async function load() {
    apply(await call<TimerState>('time.get_timer').catch(() => ({ entry: null })))
  }

  // Started, stopped or corrected in another tab or on another device (F-47): re-read once
  // per burst. The push carries no data; the timer is read through the API.
  let liveTimer: number | undefined
  onRealtime('flowtask', (msg: { kind?: string }) => {
    if (msg?.kind !== 'timer') return
    window.clearTimeout(liveTimer)
    liveTimer = window.setTimeout(load, 300)
  })

  /** Saves the checked time (the same minutes to keep it) and takes the entry off the list. */
  async function resolve(name: string, minutes: number) {
    await call('time.update_entry', { name, minutes })
    review.value = review.value.filter((r) => r.name !== name)
  }
  async function discard(name: string) {
    await call('time.delete_entry', { name })
    review.value = review.value.filter((r) => r.name !== name)
  }

  async function start(task: string) {
    busy.value = true
    try {
      apply(await call<TimerState>('time.start_timer', { task }))
    } finally {
      busy.value = false
    }
  }

  async function stop() {
    busy.value = true
    try {
      // a timer stopped after more than a day comes back in `review`
      apply(await call<TimerState>('time.stop_timer'))
    } finally {
      busy.value = false
    }
  }

  return { entry, review, seconds, busy, load, start, stop, resolve, discard, seed: apply }
})
