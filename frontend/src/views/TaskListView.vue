<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { CircleAlert, Inbox, Layers, ListChecks, Lock, CalendarClock, Plus } from '@lucide/vue'
import PageHeader from '@/components/layout/PageHeader.vue'
import FilterBar from '@/components/task/FilterBar.vue'
import TaskList from '@/components/task/TaskList.vue'
import Board from '@/components/task/Board.vue'
import BulkBar from '@/components/task/BulkBar.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import Btn from '@/components/ui/Btn.vue'
import { __ } from '@/lib/i18n'
import { defaultLayout, useListState } from '@/lib/useListState'
import { INBOX_COLUMNS, useColumns } from '@/lib/columns'
import { useTaskList, type ListQuery } from '@/lib/useTaskList'
import { useViews } from '@/stores/views'
import { useUI } from '@/stores/ui'
import type { Task } from '@/lib/types'

/** One screen for Inbox, My Tasks, Upcoming, Overdue, All Tasks and Personal; the route says which. */
interface ViewConfig {
  view: string
  title: string
  icon: any
  group?: string
  sort?: string
  layouts?: boolean
  groups?: string[]
  empty: string
  emptyText?: string
  createDefaults?: Partial<Task>
  columns?: string[]
}
const CONFIG: Record<string, ViewConfig> = {
  inbox: { view: 'inbox', title: 'Inbox', icon: Inbox, sort: 'creation desc', columns: INBOX_COLUMNS, empty: 'No new requests.', emptyText: 'New requests from employees appear here.' },
  my: { view: 'my', title: 'My Tasks', icon: ListChecks, group: 'due', empty: 'No tasks assigned to you.', emptyText: 'Tasks you accept or that are assigned to you show up here.' },
  upcoming: { view: 'upcoming', title: 'Upcoming', icon: CalendarClock, group: 'day', groups: ['day', 'none', 'project', 'priority'], empty: 'Nothing scheduled ahead.', emptyText: 'Give your tasks a due date to plan ahead.' },
  overdue: { view: 'overdue', title: 'Overdue', icon: CircleAlert, group: 'assignee', empty: 'Nothing is overdue.' },
  all: { view: 'all', title: 'All Tasks', icon: Layers, layouts: true, empty: 'No tasks found.' },
  personal: { view: 'personal', title: 'Personal', icon: Lock, group: 'status', empty: 'No personal tasks.', emptyText: 'Personal tasks are visible only to you.', createDefaults: { visibility: 'Private', task_type: 'Personal Task' } },
}

const route = useRoute()
const ui = useUI()
const views = useViews()
const cfg = computed(() => CONFIG[String(route.meta.view || 'all')])
const columns = useColumns(cfg.value.view, cfg.value.columns)
// All Tasks opens as the board (the owner, 2026-12-26); the list stays one click away, as ?layout=list
const { state, search, activeFilters, clear } = useListState({ group: cfg.value.group, sort: cfg.value.sort || '', layout: defaultLayout(route.path) })
const selected = ref<string[]>([])
const query = computed<ListQuery>(() => ({ view: cfg.value.view, filters: state.filters, search: search.value, sort: state.sort }))
const list = useTaskList(query)
watch(query, () => (selected.value = []), { deep: true })
const filtered = computed(() => activeFilters.value > 0 || !!state.search)
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <PageHeader :title="__(cfg.title)">
      <template #icon><component :is="cfg.icon" class="hidden size-4 shrink-0 text-faint sm:block" /></template>
      <template #after-title>
        <span v-if="list.loaded.value && list.names.value.length" class="text-13 text-faint tabular">{{ list.names.value.length }}{{ list.hasMore.value ? '+' : '' }}</span>
      </template>
      <template #actions>
        <Btn class="max-sm:hidden" size="sm" variant="ghost" @click="ui.openCreate(cfg.createDefaults || {})"><Plus class="size-3.5" />{{ __('New Task') }}</Btn>
      </template>
    </PageHeader>
    <FilterBar v-model:columns="columns" :state="state" :active="activeFilters" :layouts="cfg.layouts" :groups="cfg.groups" :hide="cfg.view === 'personal' ? ['assigned_to', 'requested_by'] : []" @clear="clear" @saved="views.load()" />
    <div class="min-h-0 flex-1 overflow-y-auto">
      <Board v-if="cfg.layouts && state.layout === 'board'" :filters="state.filters" :search="search" />
      <template v-else>
        <div v-if="list.error.value && !list.names.value.length" class="flex flex-col items-center gap-3 py-16 text-13 text-muted">
          {{ __('Could not load tasks.') }}
          <Btn size="sm" @click="list.load()">{{ __('Try again') }}</Btn>
        </div>
        <EmptyState
          v-else-if="list.loaded.value && !list.loading.value && !list.names.value.length"
          :icon="cfg.icon"
          :title="filtered ? __('No tasks match these filters.') : __(cfg.empty)"
          :text="filtered ? undefined : cfg.emptyText && __(cfg.emptyText)"
        >
          <Btn v-if="filtered" size="sm" @click="clear">{{ __('Clear filters') }}</Btn>
        </EmptyState>
        <TaskList
          v-else
          v-model:selected="selected"
          :names="list.names.value"
          :group="state.group"
          :loading="list.loading.value"
          :has-more="list.hasMore.value"
          :loading-more="list.loadingMore.value"
          :storage-key="cfg.view"
          :columns="columns"
          @load-more="list.loadMore()"
        />
      </template>
    </div>
    <BulkBar v-if="selected.length" v-model:selected="selected" />
  </div>
</template>
