<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { TimerOff } from '@lucide/vue'
import Btn from '@/components/ui/Btn.vue'
import { __ } from '@/lib/i18n'
import { minutesLabel } from '@/lib/dates'
import { useOpenTask } from '@/lib/nav'
import { useTimer } from '@/stores/timer'
import { useUI } from '@/stores/ui'

/** A timer left running for more than a day was stopped by the server and flagged.
 *  One line asks the user to check it: correct the time, keep it, or delete it. */
const timer = useTimer()
const ui = useUI()
const openTask = useOpenTask()
const current = computed(() => timer.review[0] || null)
const hours = ref(0)
const mins = ref(0)
const busy = ref(false)
watch(
  current,
  (r) => {
    hours.value = 0
    mins.value = 0
    if (r && r.minutes <= 8 * 60) ((hours.value = Math.floor(r.minutes / 60)), (mins.value = r.minutes % 60))
  },
  { immediate: true },
)
const entered = computed(() => Math.max(0, Math.round((hours.value || 0) * 60 + (mins.value || 0))))

async function run(job: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  try {
    await job()
    ui.toast(__('Time saved'), 'success')
  } catch (e) {
    ui.error(e)
  } finally {
    busy.value = false
  }
}
const save = () => current.value && entered.value > 0 && run(() => timer.resolve(current.value!.name, entered.value))
const keep = () => current.value && run(() => timer.resolve(current.value!.name, current.value!.minutes))
const remove = () => current.value && run(() => timer.discard(current.value!.name))
</script>

<template>
  <div v-if="current" class="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-warning/30 bg-warning/8 px-3 py-2 text-13 sm:px-4" role="status">
    <TimerOff class="size-4 shrink-0 text-warning" aria-hidden="true" />
    <p class="min-w-0 flex-1">
      {{ __('The timer ran for {0} and was stopped.', minutesLabel(current.minutes)) }}
      <button type="button" class="font-mono text-ink underline-offset-2 hover:underline" @click="openTask(current.task)">{{ current.task }}</button>
      <span class="text-muted"> · {{ current.task_title }}</span>
      <span v-if="timer.review.length > 1" class="text-muted"> · {{ __('{0} more to check', timer.review.length - 1) }}</span>
    </p>
    <form class="flex items-center gap-1.5" @submit.prevent="save">
      <span class="text-muted">{{ __('Actual time') }}</span>
      <input v-model.number="hours" type="number" min="0" max="24" :aria-label="__('Hours')" class="h-7 w-14 rounded-md border border-line bg-canvas px-1.5 tabular" />
      <span class="text-muted">{{ __('h') }}</span>
      <input v-model.number="mins" type="number" min="0" max="59" :aria-label="__('Minutes')" class="h-7 w-14 rounded-md border border-line bg-canvas px-1.5 tabular" />
      <span class="text-muted">{{ __('min') }}</span>
      <Btn type="submit" size="sm" variant="primary" :disabled="busy || !entered">{{ __('Save') }}</Btn>
    </form>
    <div class="flex items-center gap-1.5">
      <Btn size="sm" variant="ghost" :disabled="busy" @click="keep">{{ __('It was right') }}</Btn>
      <Btn size="sm" variant="ghost" class="text-danger" :disabled="busy" @click="remove">{{ __('Delete') }}</Btn>
    </div>
  </div>
</template>
