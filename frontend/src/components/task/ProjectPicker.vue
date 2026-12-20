<script setup lang="ts">
import { computed, h, ref } from 'vue'
import { FolderMinus } from '@lucide/vue'
import Popover from '@/components/ui/Popover.vue'
import MenuList, { type MenuOption } from '@/components/ui/MenuList.vue'
import { useProjects } from '@/stores/projects'
import { __ } from '@/lib/i18n'

const props = defineProps<{ project?: string | null; disabled?: boolean; showEmpty?: boolean }>()
const emit = defineEmits<{ change: [project: string | null] }>()
const projects = useProjects()
const pop = ref<InstanceType<typeof Popover> | null>(null)
const dot = (color: string) => () => h('span', { class: 'size-2.5 rounded-sm shrink-0', style: { background: color } })
const options = computed<MenuOption[]>(() => [
  { value: '__none__', label: __('No project'), icon: () => h(FolderMinus, { size: 15, class: 'text-faint' }) },
  ...projects.list.map((p) => ({ value: p.name, label: p.project_name, icon: dot(p.color || 'var(--accent)') })),
])
const current = computed(() => (props.project ? projects.map[props.project] : null))
function pick(v: string) {
  pop.value?.close()
  const value = v === '__none__' ? null : v
  if (value !== (props.project || null)) emit('change', value)
}
</script>

<template>
  <Popover ref="pop" :width="240" :disabled="disabled" @open="!projects.loaded && projects.load()">
    <template #trigger>
      <slot :current="current">
        <button v-if="project || showEmpty" type="button" :disabled="disabled" class="inline-flex min-w-0 max-w-40 items-center gap-1.5 rounded-md px-1 py-0.5 text-meta text-muted hover:bg-hover disabled:hover:bg-transparent" :aria-label="__('Project')">
          <span class="size-2 shrink-0 rounded-sm" :style="{ background: current?.color || 'var(--border-strong)' }" />
          <span class="truncate">{{ current?.project_name || (project ? project : __('No project')) }}</span>
        </button>
      </slot>
    </template>
    <MenuList :options="options" :selected="project || '__none__'" searchable :placeholder="__('Move to project…')" @pick="pick" />
  </Popover>
</template>
