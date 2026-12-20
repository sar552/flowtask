<script setup lang="ts">
import { computed, h, ref } from 'vue'
import { FolderMinus } from '@lucide/vue'
import EmptyValue from './EmptyValue.vue'
import Popover from '@/components/ui/Popover.vue'
import MenuList, { type MenuOption } from '@/components/ui/MenuList.vue'
import { useProjects } from '@/stores/projects'
import ProjectIcon from '@/components/layout/ProjectIcon.vue'
import { __ } from '@/lib/i18n'

const props = defineProps<{ project?: string | null; disabled?: boolean; showEmpty?: boolean; bulk?: boolean; promptEmpty?: boolean }>()
const emit = defineEmits<{ change: [project: string | null] }>()
const projects = useProjects()
const pop = ref<InstanceType<typeof Popover> | null>(null)
const mark = (icon: string, color: string) => () => h(ProjectIcon, { icon, color, size: 14 })
const options = computed<MenuOption[]>(() => [
  { value: '__none__', label: __('No project'), icon: () => h(FolderMinus, { size: 15, class: 'text-faint' }) },
  ...projects.list.map((p) => ({ value: p.name, label: p.project_name, icon: mark(p.icon, p.color || 'var(--accent)') })),
])
const current = computed(() => (props.project ? projects.map[props.project] : null))
function pick(v: string) {
  pop.value?.close()
  const value = v === '__none__' ? null : v
  if (props.bulk || value !== (props.project || null)) emit('change', value)
}
</script>

<template>
  <Popover ref="pop" :width="240" :disabled="disabled" @open="!projects.loaded && projects.load()">
    <template #trigger>
      <slot :current="current">
        <button v-if="project || showEmpty || promptEmpty" type="button" :disabled="disabled" class="inline-flex min-w-0 max-w-40 items-center gap-1.5 rounded-md px-1 py-0.5 text-meta text-muted hover:bg-hover disabled:hover:bg-transparent" :aria-label="__('Project')">
          <EmptyValue v-if="!project && promptEmpty" :disabled="disabled" />
          <template v-else>
            <ProjectIcon v-if="current" :icon="current.icon" :color="current.color" :size="13" /><span v-else class="size-2 shrink-0 rounded-sm" :style="{ background: 'var(--border-strong)' }" />
            <span class="truncate">{{ current?.project_name || (project ? project : __('No project')) }}</span>
          </template>
        </button>
      </slot>
    </template>
    <MenuList :options="options" :selected="bulk ? null : project || '__none__'" searchable :placeholder="__('Move to project…')" @pick="pick" />
  </Popover>
</template>
