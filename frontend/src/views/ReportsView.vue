<script setup lang="ts">
import LoadError from '@/components/ui/LoadError.vue'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { BarChart3, Table2 } from '@lucide/vue'
import PageHeader from '@/components/layout/PageHeader.vue'
import BarList from '@/components/ui/BarList.vue'
import Avatar from '@/components/ui/Avatar.vue'
import Btn from '@/components/ui/Btn.vue'
import { call } from '@/lib/api'
import { __ } from '@/lib/i18n'
import { formatDay, minutesLabel, today, addDays } from '@/lib/dates'
import { useTasks } from '@/stores/tasks'
import { useUI } from '@/stores/ui'
import type { UserCard } from '@/lib/types'

interface Summary {
  range: { start: string; end: string }
  open: number
  completed: number
  overdue: number
  unassigned: number
  avg_completion_hours: number | null
  tracked_minutes: number
  tracked_by_user: Record<string, number>
  by_priority: Record<string, number>
  by_project: { name: string; project_name: string; color: string | null; open: number }[]
  by_developer: { user: string; open: number; completed: number; overdue: number }[]
  per_day: { date: string; created: number; completed: number }[]
  by_department: { department: string; count: number }[]
  users: Record<string, UserCard>
}

const store = useTasks()
const ui = useUI()
const period = ref<'today' | 'week' | 'month' | 'custom'>('week')
const start = ref(addDays(today(), -29))
const end = ref(today())
const data = ref<Summary | null>(null)
const loading = ref(false)
const error = ref<unknown>(null)
const table = ref(false)
const hover = ref<number | null>(null)

async function load() {
  loading.value = true
  try {
    const res = await call<Summary>('reports.summary', { period: period.value, start: start.value, end: end.value })
    store.addUsers(res.users)
    data.value = res
    error.value = null
  } catch (e) {
    // The figures on screen belong to the old period; do not leave them under the new one.
    error.value = e
  } finally {
    loading.value = false
  }
}
watch([period, start, end], load, { immediate: true })

const tiles = computed(() => {
  const d = data.value
  if (!d) return []
  return [
    { label: __('Open tasks'), value: String(d.open) },
    { label: __('Completed'), value: String(d.completed) },
    { label: __('Overdue'), value: String(d.overdue), alert: d.overdue > 0 },
    { label: __('Unassigned'), value: String(d.unassigned) },
    { label: __('Average completion time'), value: d.avg_completion_hours == null ? '—' : d.avg_completion_hours < 48 ? __('{0} h', d.avg_completion_hours) : __('{0} days', Math.round(d.avg_completion_hours / 24)) },
    { label: __('Tracked time'), value: minutesLabel(d.tracked_minutes) || '0' },
  ]
})
const priorityRows = computed(() =>
  ['Urgent', 'High', 'Medium', 'Low', 'No Priority'].map((p) => ({ key: p, label: __(p), value: data.value?.by_priority[p] || 0 })).filter((r) => r.value),
)

// created vs completed: grouped bars, one y-axis
// drawn at the container's real width, so axis text stays at its CSS size instead of scaling with the SVG
const chartBox = ref<HTMLElement | null>(null)
const W = ref(640)
const H = 200
let resize: ResizeObserver | undefined
onMounted(() => {
  resize = new ResizeObserver(([entry]) => {
    if (entry.contentRect.width) W.value = Math.max(280, Math.round(entry.contentRect.width))
  })
  watch(chartBox, (el, old) => {
    if (old) resize?.unobserve(old)
    if (el) resize?.observe(el)
  }, { immediate: true })
})
onBeforeUnmount(() => resize?.disconnect())
const PAD = { l: 28, r: 8, t: 8, b: 22 }
const days = computed(() => data.value?.per_day || [])
const yMax = computed(() => {
  const m = Math.max(1, ...days.value.flatMap((d) => [d.created, d.completed]))
  const step = m <= 5 ? 1 : m <= 10 ? 2 : m <= 25 ? 5 : m <= 50 ? 10 : Math.ceil(m / 50) * 10
  return Math.ceil(m / step) * step
})
const ticks = computed(() => {
  const n = yMax.value <= 4 ? yMax.value : 4
  return Array.from({ length: n + 1 }, (_, i) => Math.round((yMax.value / n) * i))
})
const slot = computed(() => (W.value - PAD.l - PAD.r) / Math.max(1, days.value.length))
const barW = computed(() => Math.max(2, Math.min(14, (slot.value - 6) / 2 - 1)))
const y = (v: number) => PAD.t + (H - PAD.t - PAD.b) * (1 - v / yMax.value)
const labelEvery = computed(() => Math.max(1, Math.ceil(days.value.length / Math.max(2, Math.floor((W.value - PAD.l) / 72)))))
function bar(x: number, v: number) {
  const top = y(v)
  const h = H - PAD.b - top
  if (v <= 0 || h <= 0) return ''
  const r = Math.min(4, h, barW.value / 2)
  const w = barW.value
  return `M${x},${H - PAD.b}V${top + r}Q${x},${top} ${x + r},${top}H${x + w - r}Q${x + w},${top} ${x + w},${top + r}V${H - PAD.b}Z`
}
const totals = computed(() => days.value.reduce((a, d) => ({ created: a.created + d.created, completed: a.completed + d.completed }), { created: 0, completed: 0 }))
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <PageHeader :title="__('Reports')">
      <template #icon><BarChart3 class="hidden size-4 shrink-0 text-faint sm:block" /></template>
    </PageHeader>
    <div class="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2 sm:px-4">
      <div class="flex rounded-md bg-surface p-0.5" role="radiogroup" :aria-label="__('Period')">
        <button v-for="p in (['today', 'week', 'month', 'custom'] as const)" :key="p" type="button" role="radio" :aria-checked="period === p" class="h-7 rounded px-2.5 text-13" :class="period === p ? 'bg-canvas font-medium text-ink shadow-sm' : 'text-muted'" @click="period = p">
          {{ { today: __('Today'), week: __('This week'), month: __('This month'), custom: __('Custom range') }[p] }}
        </button>
      </div>
      <template v-if="period === 'custom'">
        <input v-model="start" type="date" class="h-8 rounded-md border border-line bg-canvas px-2 text-13" :aria-label="__('From')" />
        <span class="text-faint">–</span>
        <input v-model="end" type="date" class="h-8 rounded-md border border-line bg-canvas px-2 text-13" :aria-label="__('To')" />
      </template>
      <span v-if="data" class="ml-auto text-13 text-muted">{{ formatDay(data.range.start, true) }} – {{ formatDay(data.range.end, true) }}</span>
      <span v-if="loading" class="size-3.5 animate-spin rounded-full border-2 border-line border-t-accent" aria-hidden="true" />
    </div>
    <div class="min-h-0 flex-1 overflow-y-auto">
      <LoadError v-if="error && !loading" :error="error" @retry="load" />
      <div v-else-if="!data || error" class="grid grid-cols-2 gap-px p-4 sm:grid-cols-3 lg:grid-cols-6"><div v-for="i in 6" :key="i" class="skeleton h-16" /></div>
      <div v-else class="mx-auto flex max-w-[1200px] flex-col gap-8 px-3 py-5 sm:px-6">
        <dl class="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-3 lg:grid-cols-6">
          <div v-for="t in tiles" :key="t.label" class="bg-canvas px-4 py-3">
            <dt class="line-clamp-2 text-meta leading-snug text-muted" :title="t.label">{{ t.label }}</dt>
            <dd class="mt-1 text-title font-semibold tracking-[-0.02em] tabular" :class="t.alert && 'text-danger'">{{ t.value }}</dd>
          </div>
        </dl>

        <section>
          <div class="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1">
            <h2 class="text-body font-semibold">{{ __('Created versus completed') }}</h2>
            <span class="flex items-center gap-1.5 text-13 text-muted"><span class="size-2.5 rounded-sm bg-[var(--series-1)]" />{{ __('Created') }} <span class="text-ink tabular">{{ totals.created }}</span></span>
            <span class="flex items-center gap-1.5 text-13 text-muted"><span class="size-2.5 rounded-sm bg-[var(--series-2)]" />{{ __('Completed') }} <span class="text-ink tabular">{{ totals.completed }}</span></span>
            <Btn class="ml-auto" size="sm" variant="ghost" :aria-pressed="table" @click="table = !table"><Table2 class="size-3.5" />{{ table ? __('Show chart') : __('Show table') }}</Btn>
          </div>
          <div v-if="table" class="max-h-72 overflow-auto rounded-lg border border-line">
            <table class="w-full text-13">
              <thead class="sticky top-0 bg-sidebar text-left text-meta text-muted"><tr><th class="h-8 px-3 font-medium">{{ __('Date') }}</th><th class="px-3 text-right font-medium">{{ __('Created') }}</th><th class="px-3 text-right font-medium">{{ __('Completed') }}</th></tr></thead>
              <tbody><tr v-for="d in days" :key="d.date" class="border-t border-line"><td class="h-8 px-3">{{ formatDay(d.date, true) }}</td><td class="px-3 text-right tabular">{{ d.created }}</td><td class="px-3 text-right tabular">{{ d.completed }}</td></tr></tbody>
            </table>
          </div>
          <div v-else ref="chartBox" class="relative">
            <svg :viewBox="`0 0 ${W} ${H}`" :width="W" :height="H" class="block max-w-full" role="img" :aria-label="__('Created versus completed per day')" @pointerleave="hover = null">
              <g class="text-[11px]" fill="var(--text-3)">
                <template v-for="t in ticks" :key="t">
                  <line :x1="PAD.l" :x2="W - PAD.r" :y1="y(t)" :y2="y(t)" stroke="var(--border)" :stroke-dasharray="t === 0 ? undefined : '2 3'" />
                  <text :x="PAD.l - 6" :y="y(t) + 3" text-anchor="end">{{ t }}</text>
                </template>
              </g>
              <g v-for="(d, i) in days" :key="d.date">
                <rect :x="PAD.l + i * slot" :y="PAD.t" :width="slot" :height="H - PAD.t - PAD.b" :fill="hover === i ? 'var(--hover)' : 'transparent'" @pointerenter="hover = i" />
                <path :d="bar(PAD.l + i * slot + slot / 2 - barW - 1, d.created)" fill="var(--series-1)" pointer-events="none" />
                <path :d="bar(PAD.l + i * slot + slot / 2 + 1, d.completed)" fill="var(--series-2)" pointer-events="none" />
                <text v-if="i % labelEvery === 0" :x="PAD.l + i * slot + slot / 2" :y="H - 6" text-anchor="middle" class="text-[11px]" fill="var(--text-3)">{{ formatDay(d.date) }}</text>
              </g>
            </svg>
            <div
              v-if="hover !== null && days[hover]"
              class="pointer-events-none absolute top-0 rounded-md bg-canvas px-2.5 py-1.5 text-meta shadow-[var(--pop-shadow)]"
              :style="{ left: `min(calc(${((PAD.l + hover * slot + slot / 2) / W) * 100}% + 8px), calc(100% - 140px))` }"
            >
              <p class="font-medium text-ink">{{ formatDay(days[hover].date, true) }}</p>
              <p class="flex items-center gap-1.5 text-muted"><span class="size-2 rounded-sm bg-[var(--series-1)]" />{{ __('Created') }} <span class="ml-auto pl-3 text-ink tabular">{{ days[hover].created }}</span></p>
              <p class="flex items-center gap-1.5 text-muted"><span class="size-2 rounded-sm bg-[var(--series-2)]" />{{ __('Completed') }} <span class="ml-auto pl-3 text-ink tabular">{{ days[hover].completed }}</span></p>
            </div>
          </div>
        </section>

        <div class="grid gap-8 lg:grid-cols-3">
          <section>
            <h2 class="mb-3 text-body font-semibold">{{ __('Open tasks by priority') }}</h2>
            <BarList :rows="priorityRows" :empty-text="__('No open tasks.')" />
          </section>
          <section>
            <h2 class="mb-3 text-body font-semibold">{{ __('Open tasks by project') }}</h2>
            <BarList :rows="data.by_project.map((p) => ({ key: p.name, label: p.project_name, value: p.open, color: p.color }))" :empty-text="__('No open tasks in projects.')" />
          </section>
          <section>
            <h2 class="mb-3 text-body font-semibold">{{ __('Employee requests by department') }}</h2>
            <BarList :rows="data.by_department.map((d) => ({ key: d.department, label: d.department, value: d.count }))" :empty-text="__('No employee requests in this period.')" />
          </section>
        </div>

        <section class="pb-8">
          <h2 class="mb-3 text-body font-semibold">{{ __('Tasks by developer') }}</h2>
          <div class="overflow-x-auto rounded-lg border border-line">
            <table class="w-full min-w-[520px] text-13">
              <thead class="bg-sidebar text-left text-meta text-muted">
                <tr><th class="h-8 px-3 font-medium">{{ __('Developer') }}</th><th class="px-3 text-right font-medium">{{ __('Open') }}</th><th class="px-3 text-right font-medium">{{ __('Overdue') }}</th><th class="px-3 text-right font-medium">{{ __('Completed') }}</th><th class="px-3 text-right font-medium">{{ __('Tracked time') }}</th></tr>
              </thead>
              <tbody>
                <tr v-if="!data.by_developer.length"><td colspan="5" class="h-12 text-center text-muted">{{ __('No assigned tasks.') }}</td></tr>
                <tr v-for="r in data.by_developer" :key="r.user" class="border-t border-line">
                  <td class="h-10 px-3"><span class="flex items-center gap-2"><Avatar :user="store.users[r.user]" :name="r.user" :size="20" />{{ store.users[r.user]?.full_name || r.user }}</span></td>
                  <td class="px-3 text-right tabular">{{ r.open }}</td>
                  <td class="px-3 text-right tabular" :class="r.overdue ? 'text-danger' : ''">{{ r.overdue }}</td>
                  <td class="px-3 text-right tabular">{{ r.completed }}</td>
                  <td class="px-3 text-right text-muted tabular">{{ minutesLabel(data.tracked_by_user[r.user] || 0) || '—' }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  </div>
</template>
