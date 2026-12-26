<script setup lang="ts">
import { computed, ref } from 'vue'
import { CalendarDays, CalendarX } from '@lucide/vue'
import EmptyValue from './EmptyValue.vue'
import Popover from '@/components/ui/Popover.vue'
import { addDays, dueLabel, formatDay, isOverdue, nearDayName, useToday, weekday } from '@/lib/dates'
import { __ } from '@/lib/i18n'

const props = defineProps<{ date?: string | null; disabled?: boolean; status?: string; showEmpty?: boolean; label?: string; bulk?: boolean; promptEmpty?: boolean; noOverdue?: boolean; emptyText?: string }>()
const emit = defineEmits<{ change: [date: string | null] }>()
const pop = ref<InstanceType<typeof Popover> | null>(null)
const todayRef = useToday()
const quick = computed(() => {
  const t = todayRef.value
  const nextMonday = addDays(t, 7 - weekday(t))
  return [
  { label: __('Today'), value: t, hint: nearDayName(t) },
  { label: __('Tomorrow'), value: addDays(t, 1), hint: nearDayName(addDays(t, 1)) },
  { label: __('Next week'), value: nextMonday, hint: formatDay(nextMonday) },
  { label: __('In two weeks'), value: addDays(t, 14), hint: formatDay(addDays(t, 14)) },
  ]
})
function pick(v: string | null) {
  pop.value?.close()
  if (props.bulk || (v || null) !== (props.date || null)) emit('change', v)
}
const overdue = computed(() => !props.noOverdue && isOverdue(props.date, props.status))
</script>

<template>
  <Popover ref="pop" :width="230" :disabled="disabled">
    <template #trigger>
      <slot>
        <button
          v-if="date || showEmpty || promptEmpty"
          type="button"
          :disabled="disabled"
          class="inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1 py-0.5 text-meta tabular hover:bg-hover disabled:hover:bg-transparent"
          :class="overdue ? 'text-danger' : date ? 'text-muted' : 'text-faint'"
          :aria-label="(label || __('Due date')) + ': ' + (date ? formatDay(date) : __('No date'))"
        >
          <EmptyValue v-if="!date && promptEmpty" :disabled="disabled" :text="emptyText" />
          <template v-else>
            <CalendarDays class="size-3.5" aria-hidden="true" />
            {{ date ? dueLabel(date) : __('No date') }}
          </template>
        </button>
      </slot>
    </template>
    <div class="p-1">
      <button v-for="q in quick" :key="q.value" type="button" class="flex h-8 w-full items-center gap-2 rounded-md px-2 text-13 hover:bg-hover" @click="pick(q.value)">
        <span class="flex-1 text-left">{{ q.label }}</span><span class="text-meta text-faint">{{ q.hint }}</span>
      </button>
      <button v-if="date || bulk" type="button" class="flex h-8 w-full items-center gap-2 rounded-md px-2 text-13 text-muted hover:bg-hover" @click="pick(null)">
        <CalendarX class="size-3.5" aria-hidden="true" /><span class="flex-1 text-left">{{ __('No date') }}</span>
      </button>
      <label class="mt-1 flex items-center gap-2 border-t border-line px-2 pt-2 pb-1 text-meta text-muted">
        {{ __('Pick a date') }}
        <input type="date" :value="date || ''" class="ml-auto rounded border border-line bg-canvas px-1.5 py-0.5 text-13 text-ink" @change="pick(($event.target as HTMLInputElement).value || null)" />
      </label>
    </div>
  </Popover>
</template>
