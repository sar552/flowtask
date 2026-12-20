<script setup lang="ts">
import { computed, ref } from 'vue'
import { Play, Plus, Square } from '@lucide/vue'
import Btn from '@/components/ui/Btn.vue'
import Popover from '@/components/ui/Popover.vue'
import { useTimer } from '@/stores/timer'
import { useTasks } from '@/stores/tasks'
import { useUI } from '@/stores/ui'
import { call } from '@/lib/api'
import { clock, minutesLabel, today } from '@/lib/dates'
import { __ } from '@/lib/i18n'
import type { Task } from '@/lib/types'

const props = defineProps<{ task: Task }>()
const timer = useTimer()
const store = useTasks()
const ui = useUI()
const running = computed(() => timer.entry?.task === props.task.name)
const minutes = ref<number | null>(null)
const day = ref(today())
const note = ref('')

async function toggle() {
  try {
    running.value ? await timer.stop() : await timer.start(props.task.name)
    store.fetchTask(props.task.name, true)
  } catch (e) {
    ui.error(e)
  }
}
async function addManual(close: () => void) {
  if (!minutes.value || minutes.value <= 0) return
  try {
    const res = await call<{ overlaps_timer?: boolean }>('time.add_entry', { task: props.task.name, minutes: minutes.value, date: day.value, note: note.value || undefined })
    minutes.value = null
    note.value = ''
    close()
    store.fetchTask(props.task.name, true)
    // the running timer will add its own time when stopped
    if (res?.overlaps_timer) ui.toast(__('Time added. The timer is running on this task too, so check the time is not counted twice.'), 'info', undefined, 8000)
    else ui.toast(__('Time added'), 'success')
  } catch (e) {
    ui.error(e)
  }
}
</script>

<template>
  <div class="flex flex-wrap items-center gap-2">
    <Btn size="sm" :variant="running ? 'primary' : 'secondary'" :loading="timer.busy" @click="toggle">
      <component :is="running ? Square : Play" class="size-3.5" />
      <span class="tabular">{{ running ? clock(timer.seconds) : __('Start timer') }}</span>
    </Btn>
    <Popover :width="260">
      <template #trigger>
        <Btn size="sm" variant="ghost"><Plus class="size-3.5" />{{ __('Add time') }}</Btn>
      </template>
      <template #default="{ close }">
        <form class="flex flex-col gap-2 p-3 text-13" @submit.prevent="addManual(close)">
          <label class="flex items-center justify-between gap-2">{{ __('Minutes') }}<input v-model.number="minutes" type="number" min="1" max="1440" class="w-24 rounded border border-line bg-canvas px-2 py-1" autofocus /></label>
          <label class="flex items-center justify-between gap-2">{{ __('Date') }}<input v-model="day" type="date" class="rounded border border-line bg-canvas px-2 py-1" /></label>
          <input v-model="note" :placeholder="__('Note (optional)')" class="rounded border border-line bg-canvas px-2 py-1" />
          <Btn type="submit" size="sm" variant="primary" :disabled="!minutes">{{ __('Add') }}</Btn>
        </form>
      </template>
    </Popover>
    <span class="text-meta text-muted tabular">
      {{ task.estimated_minutes ? __('Spent {0} of {1}', minutesLabel(task.actual_minutes), minutesLabel(task.estimated_minutes)) : __('Spent {0}', minutesLabel(task.actual_minutes)) }}
    </span>
  </div>
</template>
