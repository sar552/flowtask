<script setup lang="ts">
import { computed, h, ref } from 'vue'
import Popover from '@/components/ui/Popover.vue'
import MenuList, { type MenuOption } from '@/components/ui/MenuList.vue'
import StatusIcon from './StatusIcon.vue'
import { STAFF_TRANSITIONS, STATUSES } from '@/lib/meta'
import { __ } from '@/lib/i18n'
import type { Status } from '@/lib/types'

const props = defineProps<{ status: Status; disabled?: boolean; showLabel?: boolean; all?: boolean }>()
const emit = defineEmits<{ change: [status: Status] }>()
const pop = ref<InstanceType<typeof Popover> | null>(null)
const options = computed<MenuOption[]>(() => {
  const allowed = props.all ? STATUSES : [props.status, ...STAFF_TRANSITIONS[props.status]]
  return STATUSES.filter((s) => allowed.includes(s)).map((s, i) => ({
    value: s,
    label: __(s),
    icon: () => h(StatusIcon, { status: s }),
    hint: String(i + 1),
  }))
})
function pick(v: string) {
  pop.value?.close()
  if (v !== props.status) emit('change', v as Status)
}
</script>

<template>
  <Popover ref="pop" :width="210" :disabled="disabled">
    <template #trigger>
      <slot :status="status">
        <button type="button" :disabled="disabled" class="inline-flex items-center gap-1.5 rounded-md px-1 py-0.5 text-13 hover:bg-hover disabled:hover:bg-transparent" :aria-label="__('Status') + ': ' + __(status)">
          <StatusIcon :status="status" />
          <span v-if="showLabel">{{ __(status) }}</span>
        </button>
      </slot>
    </template>
    <MenuList :options="options" :selected="status" @pick="pick" />
  </Popover>
</template>
