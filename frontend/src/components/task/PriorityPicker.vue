<script setup lang="ts">
import { computed, h, ref } from 'vue'
import Popover from '@/components/ui/Popover.vue'
import MenuList, { type MenuOption } from '@/components/ui/MenuList.vue'
import PriorityIcon from './PriorityIcon.vue'
import { PRIORITIES } from '@/lib/meta'
import { __ } from '@/lib/i18n'
import type { Priority } from '@/lib/types'

const props = defineProps<{ priority?: Priority | null; disabled?: boolean; showLabel?: boolean }>()
const emit = defineEmits<{ change: [p: Priority] }>()
const pop = ref<InstanceType<typeof Popover> | null>(null)
const options = computed<MenuOption[]>(() => PRIORITIES.map((p) => ({ value: p, label: __(p), icon: () => h(PriorityIcon, { priority: p }) })))
function pick(v: string) {
  pop.value?.close()
  if (v !== props.priority) emit('change', v as Priority)
}
</script>

<template>
  <Popover ref="pop" :width="200" :disabled="disabled">
    <template #trigger>
      <slot>
        <button type="button" :disabled="disabled" class="inline-flex items-center gap-1.5 rounded-md px-1 py-0.5 text-13 hover:bg-hover disabled:hover:bg-transparent" :aria-label="__('Priority') + ': ' + __(priority || 'No Priority')">
          <PriorityIcon :priority="priority" />
          <span v-if="showLabel" :class="!priority || priority === 'No Priority' ? 'text-faint' : ''">{{ __(priority || 'No Priority') }}</span>
        </button>
      </slot>
    </template>
    <MenuList :options="options" :selected="priority || 'No Priority'" @pick="pick" />
  </Popover>
</template>
