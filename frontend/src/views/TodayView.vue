<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ChevronRight, Plus, SunMedium } from '@lucide/vue'
import PageHeader from '@/components/layout/PageHeader.vue'
import TaskList from '@/components/task/TaskList.vue'
import BulkBar from '@/components/task/BulkBar.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import LoadError from '@/components/ui/LoadError.vue'
import { call } from '@/lib/api'
import { __ } from '@/lib/i18n'
import { formatDay, useToday, weekdayName } from '@/lib/dates'
import { useTaskList } from '@/lib/useTaskList'
import { useSession } from '@/stores/session'
import { useTasks } from '@/stores/tasks'
import { useUI } from '@/stores/ui'

const session = useSession()
const store = useTasks()
const ui = useUI()
const todayRef = useToday()
const open = useTaskList(ref({ view: 'today' }), 200)
const done = useTaskList(ref({ view: 'today_done' }), 100)
const selected = ref<string[]>([])
const showDone = ref(false)
const title = ref('')
const adding = ref(false)

const overdue = computed(() => open.names.value.filter((n) => (store.byName[n]?.due_date || todayRef.value) < todayRef.value))
const dueToday = computed(() => open.names.value.filter((n) => (store.byName[n]?.due_date || todayRef.value) >= todayRef.value))
// past midnight yesterday's list is stale: what was due today is now overdue, and "done today" starts empty
watch(todayRef, () => {
  open.load(true)
  done.load(true)
})
const total = computed(() => open.names.value.length + done.names.value.length)
const pct = computed(() => (total.value ? Math.round((done.names.value.length / total.value) * 100) : 0))

async function quickAdd() {
  const text = title.value.trim()
  if (!text || adding.value) return
  adding.value = true
  try {
    await store.create({ title: text, due_date: todayRef.value, assigned_to: session.user.name, status: 'To Do' })
    title.value = ''
    open.load(true)
  } catch (e) {
    ui.error(e)
  } finally {
    adding.value = false
  }
}

async function reorder(order: string[]) {
  order.forEach((n, i) => store.byName[n] && (store.byName[n].day_order = i))
  const rest = open.names.value.filter((n) => !order.includes(n))
  open.names.value = [...rest, ...order]
  try {
    await call('tasks.reorder_day', { names: order })
  } catch (e) {
    ui.error(e)
    open.load(true)
  }
}
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <PageHeader :title="__('Today')">
      <template #icon><SunMedium class="hidden size-4 shrink-0 text-faint sm:block" /></template>
      <template #after-title><span class="hidden text-13 text-faint sm:inline">{{ weekdayName(todayRef) }}, {{ formatDay(todayRef, true) }}</span></template>
    </PageHeader>
    <div class="min-h-0 flex-1 overflow-y-auto">
      <div class="mx-auto flex max-w-[960px] flex-col">
        <div class="flex items-center gap-4 px-3 pt-5 pb-3 sm:px-6">
          <div class="min-w-0 flex-1">
            <p class="text-title font-semibold tracking-[-0.02em]">{{ weekdayName(todayRef) }}</p>
            <p class="text-13 text-muted">{{ formatDay(todayRef, true) }}</p>
          </div>
          <div v-if="total" class="flex items-center gap-3" :title="__('{0} of {1} done', done.names.value.length, total)">
            <span class="text-13 text-muted tabular">{{ done.names.value.length }}/{{ total }}</span>
            <div class="h-1.5 w-28 overflow-hidden rounded-full bg-surface" role="progressbar" :aria-valuenow="pct" aria-valuemin="0" aria-valuemax="100" :aria-label="__('Done today')">
              <div class="h-full rounded-full bg-success transition-[width] duration-300" :style="{ width: pct + '%' }" />
            </div>
          </div>
        </div>
        <form class="mx-3 mb-3 flex h-10 items-center gap-2 rounded-md border border-line px-3 focus-within:border-accent sm:mx-6" @submit.prevent="quickAdd">
          <Plus class="size-4 text-faint" />
          <input v-model="title" :placeholder="__('Add a task for today')" :aria-label="__('Add a task for today')" maxlength="140" class="h-full min-w-0 flex-1 bg-transparent text-body outline-none placeholder:text-faint" :disabled="adding" />
          <span v-if="title" class="hidden text-meta text-faint sm:inline">↵</span>
        </form>

        <div v-if="open.loading.value && !open.loaded.value" class="px-3 sm:px-6"><div v-for="i in 5" :key="i" class="skeleton mb-2 h-10" /></div>
        <LoadError v-else-if="open.error.value && !open.names.value.length" :error="open.error.value" @retry="open.load(); done.load()" />
        <template v-else>
          <section v-if="overdue.length" class="sm:px-3">
            <h2 class="flex h-9 items-center gap-2 px-3 text-13 font-medium text-danger">{{ __('Overdue') }}<span class="font-normal text-faint tabular">{{ overdue.length }}</span></h2>
            <TaskList v-model:selected="selected" :names="overdue" :keyboard="false" storage-key="today-overdue" class="border-t border-line" />
          </section>
          <section class="sm:px-3">
            <h2 class="flex h-9 items-center gap-2 px-3 text-13 font-medium">{{ __('Today') }}<span class="font-normal text-faint tabular">{{ dueToday.length }}</span><span v-if="dueToday.length > 1" class="ml-auto hidden text-meta font-normal text-faint sm:inline">{{ __('Drag to set your own order') }}</span></h2>
            <TaskList v-if="dueToday.length" v-model:selected="selected" :names="dueToday" reorderable storage-key="today" class="border-t border-line" @reorder="reorder" />
            <EmptyState v-else :icon="SunMedium" :title="done.names.value.length ? __('All tasks for today are done.') : __('Nothing planned for today.')" :text="done.names.value.length ? undefined : __('Add a task above or set a due date on an existing one.')" />
          </section>
          <section v-if="done.names.value.length" class="pb-8 sm:px-3">
            <button type="button" class="flex h-9 w-full items-center gap-2 px-3 text-13 font-medium text-muted hover:text-ink" :aria-expanded="showDone" @click="showDone = !showDone">
              <ChevronRight class="size-3.5 transition-transform" :class="showDone && 'rotate-90'" />{{ __('Completed today') }}<span class="font-normal text-faint tabular">{{ done.names.value.length }}</span>
            </button>
            <TaskList v-if="showDone" :names="done.names.value" :keyboard="false" storage-key="today-done" class="border-t border-line" />
          </section>
        </template>
      </div>
    </div>
    <BulkBar v-if="selected.length" v-model:selected="selected" />
  </div>
</template>
