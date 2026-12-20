<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Archive, ArchiveRestore, FolderX, MoreHorizontal, Pencil, Plus, Star } from '@lucide/vue'
import PageHeader from '@/components/layout/PageHeader.vue'
import ProjectDialog from '@/components/layout/ProjectDialog.vue'
import ProjectIcon from '@/components/layout/ProjectIcon.vue'
import FilterBar from '@/components/task/FilterBar.vue'
import TaskList from '@/components/task/TaskList.vue'
import Board from '@/components/task/Board.vue'
import BulkBar from '@/components/task/BulkBar.vue'
import LoadError from '@/components/ui/LoadError.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import Btn from '@/components/ui/Btn.vue'
import Popover from '@/components/ui/Popover.vue'
import MenuList from '@/components/ui/MenuList.vue'
import { __ } from '@/lib/i18n'
import { formatDay } from '@/lib/dates'
import { useListState } from '@/lib/useListState'
import { useColumns } from '@/lib/columns'
import { useTaskList, type ListQuery } from '@/lib/useTaskList'
import { useProjects } from '@/stores/projects'
import { useSession } from '@/stores/session'
import { useViews } from '@/stores/views'
import { useUI } from '@/stores/ui'

const route = useRoute()
const router = useRouter()
const projects = useProjects()
const session = useSession()
const views = useViews()
const ui = useUI()
const name = computed(() => String(route.params.name))
const project = computed(() => projects.map[name.value])
const tabs = [
  { key: 'open', label: 'Open', completed: false },
  { key: 'done', label: 'Completed', completed: true },
  { key: 'all', label: 'All', completed: undefined },
] as const
type TabKey = (typeof tabs)[number]['key']
/** The tab is part of the address, so a refresh, a shared link or Back keeps it. */
const tab = computed<TabKey>({
  get: () => (tabs.find((t) => t.key === route.query.tab)?.key ?? 'open'),
  set: (v) => {
    router.replace({ query: { ...route.query, tab: v === 'open' ? undefined : v } })
  },
})
const { state, search, activeFilters, clear } = useListState({ group: 'status', layout: 'list' })
const columns = useColumns('project', ['type', 'due', 'priority', 'assignee', 'tags'])
const selected = ref<string[]>([])
const dialog = ref(false)
const fav = computed(() => (session.prefs.favorite_projects || []).includes(name.value))
const filters = computed(() => {
  const t = tabs.find((x) => x.key === tab.value)!
  return t.completed === undefined ? state.filters : { ...state.filters, completed: t.completed }
})
/** Unknown or not ours: decided once both project lists have answered. */
const missing = ref(false)
async function findProject() {
  missing.value = false
  if (!projects.loaded) await projects.load()
  if (!project.value && !projects.archivedLoaded) await projects.loadArchived()
  missing.value = !project.value && !projects.error
}
watch(name, findProject, { immediate: true })
const query = computed<ListQuery>(() => ({ view: 'project', project: name.value, filters: filters.value, search: search.value, sort: state.sort }))
const list = useTaskList(query, 50, () => !!project.value)
watch(query, () => (selected.value = []), { deep: true })
const pct = computed(() => {
  const p = project.value?.progress
  return p?.total ? Math.round((p.done / p.total) * 100) : 0
})

async function menu(action: string) {
  if (action === 'edit') dialog.value = true
  else if (action === 'archive' || action === 'restore') {
    try {
      await projects.save({ archived: action === 'archive' ? 1 : 0 }, name.value, project.value?.modified)
      ui.toast(action === 'archive' ? __('Project archived') : __('Project restored'), 'success')
      if (action === 'archive') router.push('/projects')
    } catch (e) {
      ui.error(e)
    }
  }
}
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <PageHeader :title="project?.project_name || name" :crumbs="[{ label: __('Projects'), to: '/projects' }]">
      <template #icon><ProjectIcon v-if="project" :icon="project.icon" :color="project.color" :size="16" /><span v-else class="size-3 shrink-0 rounded-[4px] bg-[var(--border-strong)]" /></template>
      <template #after-title>
        <button v-if="project" type="button" class="inline-flex size-7 items-center justify-center rounded-md hover:bg-hover" :class="fav ? 'text-warning' : 'text-faint'" :aria-label="fav ? __('Remove from favorites') : __('Add to favorites')" @click="projects.toggleFavorite(name)"><Star class="size-3.5" :class="fav && 'fill-current'" /></button>
      </template>
      <template #actions>
        <Btn v-if="project" class="max-sm:hidden" size="sm" variant="ghost" @click="ui.openCreate({ project: name })"><Plus class="size-3.5" />{{ __('New Task') }}</Btn>
        <Popover v-if="project" :width="190" placement="bottom-end">
          <template #trigger><button type="button" class="inline-flex size-8 items-center justify-center rounded-md text-muted hover:bg-hover" :aria-label="__('Project actions')"><MoreHorizontal class="size-4" /></button></template>
          <template #default="{ close }">
            <MenuList
              :options="[
                { value: 'edit', label: __('Edit project'), icon: Pencil },
                project?.archived ? { value: 'restore', label: __('Restore project'), icon: ArchiveRestore } : { value: 'archive', label: __('Archive project'), icon: Archive },
              ]"
              @pick="(a) => (close(), menu(a))"
            />
          </template>
        </Popover>
      </template>
    </PageHeader>
    <div v-if="project" class="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-line px-3 py-2.5 text-13 sm:px-4">
      <div class="flex gap-0.5" role="tablist">
        <button v-for="t in tabs" :key="t.key" type="button" role="tab" :aria-selected="tab === t.key" class="h-7 rounded-md px-2.5" :class="tab === t.key ? 'bg-hover font-medium text-ink' : 'text-muted hover:text-ink'" @click="tab = t.key">{{ __(t.label) }}</button>
      </div>
      <div v-if="project.progress?.total" class="flex items-center gap-2 text-muted">
        <div class="h-1.5 w-28 overflow-hidden rounded-full bg-surface"><div class="h-full rounded-full" :style="{ width: pct + '%', background: project.color }" /></div>
        <span class="tabular">{{ __('{0}% done', pct) }} · {{ __('{0} open', project.progress.open) }}</span>
      </div>
      <span v-if="project.start_date" class="text-muted">{{ __('Start') }}: {{ formatDay(project.start_date, true) }}</span>
      <span v-if="project.target_date" class="text-muted">{{ __('Target') }}: {{ formatDay(project.target_date, true) }}</span>
      <p v-if="project.description" class="w-full truncate text-muted sm:w-auto sm:max-w-md">{{ project.description }}</p>
    </div>
    <EmptyState v-if="missing" :icon="FolderX" :title="__('Project not found')" :text="__('It may have been deleted, or you do not have access to it.')">
      <Btn size="sm" @click="router.push('/projects')">{{ __('All projects') }}</Btn>
    </EmptyState>
    <LoadError v-else-if="!project && projects.error" :error="projects.error" @retry="findProject" />
    <template v-else-if="project">
    <FilterBar v-model:columns="columns" :state="state" :active="activeFilters" layouts :hide="['project']" @clear="clear" @saved="views.load()" />
    <div class="min-h-0 flex-1 overflow-y-auto">
      <Board v-if="state.layout === 'board'" :filters="state.filters" :search="search" :project="name" />
      <template v-else>
        <LoadError v-if="list.error.value && !list.names.value.length" :error="list.error.value" @retry="list.load()" />
        <EmptyState v-else-if="list.loaded.value && !list.loading.value && !list.names.value.length" :title="__('No tasks in this project yet.')">
          <Btn size="sm" variant="primary" @click="ui.openCreate({ project: name })">{{ __('Add a task') }}</Btn>
        </EmptyState>
        <TaskList
          v-else
          v-model:selected="selected"
          :names="list.names.value"
          :group="state.group"
          :loading="list.loading.value"
          :has-more="list.hasMore.value"
          :loading-more="list.loadingMore.value"
          :columns="columns"
          :storage-key="'project-' + name"
          @load-more="list.loadMore()"
        />
      </template>
    </div>
    </template>
    <BulkBar v-if="selected.length" v-model:selected="selected" />
    <ProjectDialog :open="dialog" :project="project" @close="dialog = false" />
  </div>
</template>
