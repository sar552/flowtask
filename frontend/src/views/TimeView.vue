<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ChevronLeft, ChevronRight, Timer, Trash2 } from '@lucide/vue'
import PageHeader from '@/components/layout/PageHeader.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import LoadError from '@/components/ui/LoadError.vue'
import Btn from '@/components/ui/Btn.vue'
import { call } from '@/lib/api'
import { __ } from '@/lib/i18n'
import { addDays, formatDateTime, formatDay, isoDay, minutesLabel, toMoment, today, weekday, weekdayName } from '@/lib/dates'
import { useOpenTask } from '@/lib/nav'
import { useTimer } from '@/stores/timer'
import { useUI } from '@/stores/ui'

interface Entry { name: string; task: string; task_title: string | null; source: 'Timer' | 'Manual'; started_at: string; ended_at: string | null; minutes: number; note: string | null }

const ui = useUI()
const timer = useTimer()
const openTask = useOpenTask()
const weekStart = ref(addDays(today(), -weekday(today())))
const rows = ref<Entry[]>([])
const loading = ref(false)
const error = ref<unknown>(null)

async function load() {
  loading.value = true
  try {
    rows.value = await call<Entry[]>('time.entries', { start: weekStart.value, end: addDays(weekStart.value, 6) })
    error.value = null
  } catch (e) {
    // Never show last week's hours under this week's heading.
    rows.value = []
    error.value = e
  } finally {
    loading.value = false
  }
}
watch([weekStart, () => timer.entry], load, { immediate: true })

const days = computed(() => {
  const map = new Map<string, Entry[]>()
  for (const r of rows.value) {
    const d = isoDay(toMoment(r.started_at))
    if (!map.has(d)) map.set(d, [])
    map.get(d)!.push(r)
  }
  return [...map.entries()].map(([day, items]) => ({ day, items, total: items.reduce((a, b) => a + (b.minutes || 0), 0) }))
})
const total = computed(() => rows.value.reduce((a, b) => a + (b.minutes || 0), 0))

async function remove(e: Entry) {
  const ok = await ui.ask({ title: __('Delete time entry'), text: __('{0} on {1} will be removed.', minutesLabel(e.minutes), e.task), confirmLabel: __('Delete'), danger: true })
  if (ok === null) return
  try {
    await call('time.delete_entry', { name: e.name })
    rows.value = rows.value.filter((r) => r.name !== e.name)
  } catch (err) {
    ui.error(err)
  }
}
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <PageHeader :title="__('Time')">
      <template #icon><Timer class="hidden size-4 shrink-0 text-faint sm:block" /></template>
    </PageHeader>
    <div class="flex items-center gap-2 border-b border-line px-3 py-2 sm:px-4">
      <button type="button" class="inline-flex size-8 items-center justify-center rounded-md text-muted hover:bg-hover" :aria-label="__('Previous week')" @click="weekStart = addDays(weekStart, -7)"><ChevronLeft class="size-4" /></button>
      <button type="button" class="inline-flex size-8 items-center justify-center rounded-md text-muted hover:bg-hover" :aria-label="__('Next week')" @click="weekStart = addDays(weekStart, 7)"><ChevronRight class="size-4" /></button>
      <Btn size="sm" variant="ghost" @click="weekStart = addDays(today(), -weekday(today()))">{{ __('This week') }}</Btn>
      <span class="text-body font-medium">{{ formatDay(weekStart) }} – {{ formatDay(addDays(weekStart, 6), true) }}</span>
      <span class="ml-auto text-13 text-muted">{{ __('Total') }}: <span class="font-medium text-ink tabular">{{ minutesLabel(total) || '0' }}</span></span>
    </div>
    <div class="min-h-0 flex-1 overflow-y-auto">
      <div class="mx-auto max-w-[860px] px-3 py-4 sm:px-6">
        <div v-if="loading && !rows.length" class="space-y-2" aria-hidden="true"><div v-for="i in 5" :key="i" class="skeleton h-10" /></div>
        <LoadError v-else-if="error" :error="error" @retry="load" />
        <EmptyState v-else-if="!rows.length" :icon="Timer" :title="__('No time tracked this week.')" :text="__('Start the timer on a task, or add time by hand from the task panel.')" />
        <section v-for="d in days" :key="d.day" class="mb-5">
          <h2 class="flex h-9 items-center justify-between border-b border-line text-13 font-medium">
            <span>{{ weekdayName(d.day) }}, {{ formatDay(d.day) }}</span>
            <span class="text-muted tabular">{{ minutesLabel(d.total) }}</span>
          </h2>
          <ul>
            <li v-for="e in d.items" :key="e.name" class="group flex items-center gap-3 border-b border-line py-2 text-13">
              <span class="w-24 shrink-0 text-muted tabular">{{ formatDateTime(e.started_at).split(', ').pop() }}</span>
              <button type="button" class="min-w-0 flex-1 text-left hover:underline" @click="openTask(e.task)">
                <span class="mr-2 font-mono text-meta text-faint">{{ e.task }}</span><span class="text-ink">{{ e.task_title }}</span>
                <span v-if="e.note" class="block truncate text-meta text-muted">{{ e.note }}</span>
              </button>
              <span class="shrink-0 rounded bg-surface px-1.5 text-meta text-muted">{{ e.source === 'Timer' ? __('Timer') : __('Manual') }}</span>
              <span class="min-w-16 shrink-0 text-right font-medium whitespace-nowrap tabular">{{ minutesLabel(e.minutes) }}</span>
              <button type="button" class="inline-flex size-7 items-center justify-center rounded-md text-faint opacity-0 hover:bg-hover hover:text-danger group-hover:opacity-100 focus-visible:opacity-100" :aria-label="__('Delete time entry')" @click="remove(e)"><Trash2 class="size-3.5" /></button>
            </li>
          </ul>
        </section>
      </div>
    </div>
  </div>
</template>
