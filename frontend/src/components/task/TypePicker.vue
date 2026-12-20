<script setup lang="ts">
import { computed, h, ref } from 'vue'
import Popover from '@/components/ui/Popover.vue'
import MenuList, { type MenuOption } from '@/components/ui/MenuList.vue'
import TypeIcon from './TypeIcon.vue'
import { useSession } from '@/stores/session'
import { __ } from '@/lib/i18n'

const props = defineProps<{ type?: string | null; disabled?: boolean; showLabel?: boolean; requester?: boolean; personal?: boolean }>()
const emit = defineEmits<{ change: [type: string] }>()
const session = useSession()
const pop = ref<InstanceType<typeof Popover> | null>(null)
const options = computed<MenuOption[]>(() =>
  session.taskTypes
    .filter((t) => !t.disabled && (!props.requester || t.requester_can_select) && (props.personal || !t.is_personal))
    .map((t) => ({ value: t.name, label: __(t.type_name), icon: () => h(TypeIcon, { type: t.name }) })),
)
function pick(v: string) {
  pop.value?.close()
  if (v !== props.type) emit('change', v)
}
</script>

<template>
  <Popover ref="pop" :width="220" :disabled="disabled">
    <template #trigger>
      <slot>
        <button type="button" :disabled="disabled" class="inline-flex items-center gap-1.5 rounded-md px-1 py-0.5 text-13 hover:bg-hover disabled:hover:bg-transparent" :aria-label="__('Type') + ': ' + __(type || 'General Task')">
          <TypeIcon :type="type" />
          <span v-if="showLabel">{{ __(type || 'General Task') }}</span>
        </button>
      </slot>
    </template>
    <MenuList :options="options" :selected="type" @pick="pick" />
  </Popover>
</template>
