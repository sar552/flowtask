<script setup lang="ts">
import { computed, h, ref } from 'vue'
import { Users, UserX } from '@lucide/vue'
import EmptyValue from './EmptyValue.vue'
import Popover from '@/components/ui/Popover.vue'
import MenuList, { type MenuOption } from '@/components/ui/MenuList.vue'
import { call } from '@/lib/api'
import { __ } from '@/lib/i18n'

// A team's name is its id (FlowTask Team is named by team_name), so the current team shows without a lookup;
// the list loads only when the picker opens.
const props = defineProps<{ team?: string | null; disabled?: boolean; promptEmpty?: boolean }>()
const emit = defineEmits<{ change: [team: string | null] }>()
const pop = ref<InstanceType<typeof Popover> | null>(null)
const teams = ref<{ name: string; team_name: string; disabled?: 0 | 1 }[]>([])
async function load() {
  const all = await call<typeof teams.value>('workspace.list_teams').catch(() => [])
  teams.value = (all || []).filter((t) => !t.disabled || t.name === props.team)
}
const options = computed<MenuOption[]>(() => [
  { value: '__none__', label: __('No team'), icon: () => h(UserX, { size: 15, class: 'text-faint' }) },
  ...teams.value.map((t) => ({ value: t.name, label: t.team_name, icon: () => h(Users, { size: 15, class: 'text-muted' }) })),
])
function pick(v: string) {
  pop.value?.close()
  const value = v === '__none__' ? null : v
  if (value !== (props.team || null)) emit('change', value)
}
</script>

<template>
  <Popover ref="pop" :width="220" :disabled="disabled" @open="load">
    <template #trigger>
      <button type="button" :disabled="disabled" class="inline-flex min-w-0 max-w-40 items-center gap-1.5 rounded-md px-1 py-0.5 text-13 hover:bg-hover disabled:hover:bg-transparent" :class="team ? 'text-ink' : 'text-faint'" :aria-label="__('Team') + ': ' + (team || __('No team'))">
        <EmptyValue v-if="!team && promptEmpty" :disabled="disabled" />
        <template v-else>
          <Users class="size-3.5 shrink-0 text-muted" aria-hidden="true" />
          <span class="truncate">{{ team || __('No team') }}</span>
        </template>
      </button>
    </template>
    <MenuList :options="options" :selected="team || '__none__'" @pick="pick" />
  </Popover>
</template>
