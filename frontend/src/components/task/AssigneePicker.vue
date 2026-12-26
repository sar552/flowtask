<script setup lang="ts">
import { computed, h, ref } from 'vue'
import { UserRound } from '@lucide/vue'
import EmptyValue from './EmptyValue.vue'
import Popover from '@/components/ui/Popover.vue'
import MenuList, { type MenuOption } from '@/components/ui/MenuList.vue'
import Avatar from '@/components/ui/Avatar.vue'
import { call } from '@/lib/api'
import { __ } from '@/lib/i18n'
import { useTasks } from '@/stores/tasks'
import { useSession } from '@/stores/session'
import type { UserCard } from '@/lib/types'

const props = withDefaults(defineProps<{ user?: string | null; disabled?: boolean; showLabel?: boolean; promptEmpty?: boolean; purpose?: string; task?: string; allowNone?: boolean; bulk?: boolean; emptyText?: string }>(), {
  purpose: 'assign',
  allowNone: true,
})
const emit = defineEmits<{ change: [user: string | null] }>()
const store = useTasks()
const session = useSession()
const pop = ref<InstanceType<typeof Popover> | null>(null)
const people = ref<UserCard[]>([])
let timer: number | undefined

async function search(q = '') {
  window.clearTimeout(timer)
  timer = window.setTimeout(async () => {
    people.value = await call<UserCard[]>('workspace.people', { q, purpose: props.purpose, task: props.task, limit: 30 }).catch(() => [])
    store.addUsers(Object.fromEntries(people.value.map((u) => [u.name, u])))
  }, q ? 200 : 0)
}

const options = computed<MenuOption[]>(() => {
  const me = session.user.name
  const list = [...people.value].sort((a, b) => (a.name === me ? -1 : b.name === me ? 1 : 0))
  const opts: MenuOption[] = list.map((u) => ({
    value: u.name,
    label: u.name === me ? `${u.full_name} (${__('me')})` : u.full_name,
    keywords: u.name,
    icon: () => h(Avatar, { user: u, size: 18 }),
  }))
  if (props.allowNone) opts.unshift({ value: '__none__', label: __('Unassigned'), icon: () => h(UserRound, { size: 16, class: 'text-faint' }) })
  return opts
})
const card = computed(() => (props.user ? store.users[props.user] : null))
function pick(v: string) {
  pop.value?.close()
  const value = v === '__none__' ? null : v
  if (props.bulk || value !== (props.user || null)) emit('change', value)
}
</script>

<template>
  <Popover ref="pop" :width="250" :disabled="disabled" @open="search()">
    <template #trigger>
      <slot :card="card">
        <button type="button" :disabled="disabled" class="inline-flex min-w-0 items-center gap-1.5 rounded-md px-1 py-0.5 text-13 hover:bg-hover disabled:hover:bg-transparent" :aria-label="__('Assignee') + ': ' + (card?.full_name || __('Unassigned'))">
          <EmptyValue v-if="!user && promptEmpty" :disabled="disabled" :text="emptyText" />
          <template v-else>
            <Avatar v-if="user" :user="card" :name="user" :size="20" />
            <span v-else class="inline-flex size-5 items-center justify-center rounded-full border border-dashed border-line-strong text-faint"><UserRound class="size-3" /></span>
            <span v-if="showLabel" class="truncate" :class="!user && 'text-faint'">{{ card?.full_name || user || __('Unassigned') }}</span>
          </template>
        </button>
      </slot>
    </template>
    <MenuList :options="options" :selected="bulk ? null : user || '__none__'" searchable :placeholder="__('Assign to…')" @pick="pick" @search="search" />
  </Popover>
</template>
