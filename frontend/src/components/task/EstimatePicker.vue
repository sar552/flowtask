<script setup lang="ts">
import { ref } from 'vue'
import { Clock, X } from '@lucide/vue'
import Popover from '@/components/ui/Popover.vue'
import Btn from '@/components/ui/Btn.vue'
import EmptyValue from './EmptyValue.vue'
import { minutesLabel } from '@/lib/dates'
import { __ } from '@/lib/i18n'

/** The developer's time estimate: common amounts in one click, any other amount in minutes. */
const props = defineProps<{ minutes?: number | null; disabled?: boolean }>()
const emit = defineEmits<{ change: [minutes: number | null] }>()
const PRESETS = [15, 30, 60, 120, 240, 480]
const pop = ref<InstanceType<typeof Popover> | null>(null)
const custom = ref<number | null>(null)

function pick(value: number | null) {
  pop.value?.close()
  if ((value || null) !== (props.minutes || null)) emit('change', value)
}
function submit() {
  const value = Math.round(Number(custom.value))
  if (value > 0) pick(value)
}
</script>

<template>
  <Popover ref="pop" :width="232" :disabled="disabled" @open="custom = minutes || null">
    <template #trigger>
      <button
        type="button"
        :disabled="disabled"
        class="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-1 py-0.5 text-13 tabular-nums hover:bg-hover disabled:hover:bg-transparent"
        :aria-label="__('Estimate') + ': ' + (minutes ? minutesLabel(minutes) : __('No estimate'))"
      >
        <EmptyValue v-if="!minutes" :disabled="disabled" />
        <template v-else><Clock class="size-3.5 shrink-0 text-muted" aria-hidden="true" />{{ minutesLabel(minutes) }}</template>
      </button>
    </template>
    <div class="p-1">
      <div class="grid grid-cols-3 gap-1">
        <button
          v-for="p in PRESETS"
          :key="p"
          type="button"
          class="h-8 rounded-md text-13 tabular-nums hover:bg-hover"
          :class="p === minutes && 'bg-hover font-medium'"
          @click="pick(p)"
        >{{ minutesLabel(p) }}</button>
      </div>
      <button v-if="minutes" type="button" class="mt-1 flex h-8 w-full items-center gap-2 rounded-md px-2 text-13 text-muted hover:bg-hover" @click="pick(null)">
        <X class="size-3.5" aria-hidden="true" /><span class="flex-1 text-left">{{ __('No estimate') }}</span>
      </button>
      <form class="mt-1 flex items-center gap-2 border-t border-line px-1 pt-2 pb-1" @submit.prevent="submit">
        <input
          v-model.number="custom"
          type="number"
          min="1"
          max="10000"
          step="5"
          :placeholder="__('Minutes')"
          class="h-8 min-w-0 flex-1 rounded-md border border-line bg-canvas px-2 text-13 tabular-nums outline-none focus:border-accent"
          :aria-label="__('Estimate in minutes')"
        />
        <Btn type="submit" size="sm" :disabled="!custom || custom <= 0">{{ __('Set') }}</Btn>
      </form>
    </div>
  </Popover>
</template>
