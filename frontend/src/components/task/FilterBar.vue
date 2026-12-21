<script setup lang="ts">
import { computed, h, ref } from 'vue'
import { ArrowUpDown, Bookmark, Columns3, LayoutList, ListFilter, Rows3, Search, SlidersHorizontal, X } from '@lucide/vue'
import { ALL_COLUMNS, COLUMN_LABELS } from '@/lib/columns'
import Popover from '@/components/ui/Popover.vue'
import MenuList, { type MenuOption } from '@/components/ui/MenuList.vue'
import Btn from '@/components/ui/Btn.vue'
import StatusIcon from './StatusIcon.vue'
import PriorityIcon from './PriorityIcon.vue'
import TypeIcon from './TypeIcon.vue'
import Avatar from '@/components/ui/Avatar.vue'
import { PRIORITIES, STATUSES } from '@/lib/meta'
import { formatDay } from '@/lib/dates'
import { __ } from '@/lib/i18n'
import { call } from '@/lib/api'
import { useSession } from '@/stores/session'
import { useProjects } from '@/stores/projects'
import { useTasks } from '@/stores/tasks'
import { useUI } from '@/stores/ui'
import type { ListState } from '@/lib/useListState'
import type { UserCard } from '@/lib/types'

const props = withDefaults(defineProps<{ state: ListState; active: number; groups?: string[]; sorts?: string[]; layouts?: boolean; viewType?: string; hide?: string[] }>(), {
  groups: () => ['none', 'status', 'priority', 'project', 'type', 'assignee', 'due'],
  sorts: () => ['modified desc', 'creation desc', 'due_sort asc', 'priority_rank asc', 'title asc'],
})
const emit = defineEmits<{ clear: []; saved: [] }>()
/** Bound only by list screens: which optional columns the rows show. */
const columns = defineModel<string[]>('columns')
function toggleColumn(c: string) {
  if (!columns.value) return
  columns.value = columns.value.includes(c) ? columns.value.filter((x) => x !== c) : ALL_COLUMNS.filter((x) => x === c || columns.value!.includes(x))
}
const session = useSession()
const projects = useProjects()
const store = useTasks()
const ui = useUI()
const searchEl = ref<HTMLInputElement | null>(null)
const people = ref<UserCard[]>([])
const facet = ref<string>('status')


const groupLabels: Record<string, string> = { day: 'Day', none: 'No grouping', status: 'Status', priority: 'Priority', project: 'Project', type: 'Type', assignee: 'Assignee', due: 'Due date' }
const sortLabels: Record<string, string> = {
  'modified desc': 'Last updated',
  'creation desc': 'Newest first',
  'creation asc': 'Oldest first',
  'due_sort asc': 'Due date',
  'priority_rank asc': 'Priority',
  'title asc': 'Title',
  'completed_on desc': 'Completed',
}

const facets = computed(() =>
  [
    { key: 'status', label: __('Status') },
    session.doesWork && { key: 'priority', label: __('Priority') },
    { key: 'task_type', label: __('Type') },
    session.doesWork && { key: 'project', label: __('Project') },
    session.doesWork && { key: 'assigned_to', label: __('Assignee') },
    session.doesWork && { key: 'requested_by', label: __('Requester') },
    session.doesWork && { key: 'tags', label: __('Tags') },
    { key: 'dates', label: __('More') },
  ].filter((f): f is { key: string; label: string } => !!f && !props.hide?.includes(f.key)),
)

const tagOptions = ref<{ tag: string; count: number }[]>([])
async function loadTags(q = '') {
  tagOptions.value = await call<{ tag: string; count: number }[]>('tasks.tag_options', { q: q || undefined }).catch((e) => (ui.error(e), []))
}
/** The Completed switch: undefined (any), true or false. */
const completed = computed({
  get: () => ((props.state.filters as any).completed === true ? 'yes' : (props.state.filters as any).completed === false ? 'no' : 'any'),
  set: (v: string) => {
    const f = props.state.filters as any
    if (v === 'any') delete f.completed
    else f.completed = v === 'yes'
  },
})

async function loadPeople(q = '') {
  people.value = await call<UserCard[]>('workspace.people', { q, purpose: facet.value === 'assigned_to' ? 'assign' : 'follow', limit: 30 }).catch(() => [])
  store.addUsers(Object.fromEntries(people.value.map((u) => [u.name, u])))
}

const facetOptions = computed<MenuOption[]>(() => {
  switch (facet.value) {
    case 'status':
      return STATUSES.map((s) => ({ value: s, label: __(s), icon: () => h(StatusIcon, { status: s }) }))
    case 'priority':
      return PRIORITIES.map((p) => ({ value: p, label: __(p), icon: () => h(PriorityIcon, { priority: p }) }))
    case 'task_type':
      return session.taskTypes.filter((t) => !t.disabled).map((t) => ({ value: t.name, label: __(t.type_name), icon: () => h(TypeIcon, { type: t.name }) }))
    case 'project':
      return projects.list.map((p) => ({ value: p.name, label: p.project_name, icon: () => h('span', { class: 'size-2.5 rounded-sm', style: { background: p.color } }) }))
    case 'assigned_to':
    case 'requested_by': {
      const opts: MenuOption[] = people.value.map((u) => ({ value: u.name, label: u.full_name, icon: () => h(Avatar, { user: u, size: 18 }) }))
      if (facet.value === 'assigned_to') opts.unshift({ value: '__unassigned__', label: __('Unassigned') })
      return opts
    }
    case 'tags': {
      // a tag already chosen stays in the list even if no visible task carries it now
      const known = new Set(tagOptions.value.map((t) => t.tag))
      const extra = selectedOf('tags').filter((t) => !known.has(t)).map((t) => ({ value: t, label: t }))
      return [...extra, ...tagOptions.value.map((t) => ({ value: t.tag, label: t.tag }))]
    }
    default:
      return []
  }
})

function selectedOf(key: string): string[] {
  return ((props.state.filters as any)[key] as string[]) || []
}
function toggleValue(key: string, value: string) {
  const cur = new Set(selectedOf(key))
  cur.has(value) ? cur.delete(value) : cur.add(value)
  ;(props.state.filters as any)[key] = cur.size ? [...cur] : undefined
}
function openFacet(key: string) {
  facet.value = key
  if (key === 'project' && !projects.loaded) projects.load()
  if (key === 'assigned_to' || key === 'requested_by') loadPeople()
  if (key === 'tags') loadTags()
}

const chips = computed(() => {
  const out: { key: string; label: string; value?: string }[] = []
  const f = props.state.filters as any
  const name = (key: string, v: string) => {
    if (key === 'project') return projects.map[v]?.project_name || v
    if (key === 'assigned_to' || key === 'requested_by') return v === '__unassigned__' ? __('Unassigned') : store.users[v]?.full_name || v
    return __(v)
  }
  for (const key of ['status', 'priority', 'task_type', 'project', 'assigned_to', 'requested_by', 'tags']) {
    for (const v of f[key] || []) out.push({ key, value: v, label: name(key, v) })
  }
  if (f.overdue) out.push({ key: 'overdue', label: __('Overdue') })
  if (f.completed === true) out.push({ key: 'completed', label: __('Completed') })
  if (f.completed === false) out.push({ key: 'completed', label: __('Not completed') })
  if (f.archived) out.push({ key: 'archived', label: __('Archived') })
  const span = (a?: string, b?: string) => (a ? formatDay(a) : '…') + ' – ' + (b ? formatDay(b) : '…')
  if (f.created_from || f.created_to) out.push({ key: 'created', label: __('Created: {0}', span(f.created_from, f.created_to)) })
  if (f.due_from || f.due_to) out.push({ key: 'due', label: __('Due: {0}', span(f.due_from, f.due_to)) })
  return out
})
function removeChip(c: { key: string; value?: string }) {
  const f = props.state.filters as any
  if (c.value !== undefined) toggleValue(c.key, c.value)
  else if (c.key === 'created') (delete f.created_from, delete f.created_to)
  else if (c.key === 'due') (delete f.due_from, delete f.due_to)
  else delete f[c.key]
}

async function saveView() {
  const title = await ui.ask({ title: __('Save view'), text: __('Saves the current filters, sorting and grouping.'), placeholder: __('View name'), confirmLabel: __('Save'), needText: true })
  if (!title) return
  try {
    await call('account.save_view', {
      values: { title, view_type: props.state.layout, query: { route: location.pathname.replace(/^\/flowtask/, '') || '/', search: props.state.search, sort: props.state.sort, group: props.state.group, filters: props.state.filters } },
    })
    ui.toast(__('View saved'), 'success')
    emit('saved')
  } catch (e) {
    ui.error(e)
  }
}
</script>

<template>
  <div class="flex flex-col gap-2 border-b border-line px-3 py-2 sm:px-4">
    <div class="flex items-center gap-1.5">
      <label class="relative flex h-8 min-w-0 flex-1 items-center sm:max-w-72">
        <Search class="pointer-events-none absolute left-2.5 size-3.5 text-faint" aria-hidden="true" />
        <input
          ref="searchEl"
          v-model.trim="state.search"
          type="search"
          data-page-search
          :placeholder="__('Search tasks')"
          :aria-label="__('Search tasks')"
          class="h-8 w-full rounded-md border border-transparent bg-surface pr-2 pl-8 text-13 outline-none placeholder:text-faint focus:border-line-strong focus:bg-canvas"
          @keydown.escape="(state.search = '', ($event.target as HTMLInputElement).blur())"
        />
      </label>
      <div class="ml-auto flex items-center gap-1">
        <Popover :width="300" placement="bottom-end" @open="openFacet(facet)">
          <template #trigger>
            <Btn variant="ghost" size="sm" :aria-label="__('Filter')" :title="__('Filter')">
              <ListFilter class="size-3.5" /><span class="hidden lg:inline">{{ __('Filter') }}</span>
              <span v-if="active" class="rounded bg-accent-soft px-1 text-meta font-semibold text-accent tabular">{{ active }}</span>
            </Btn>
          </template>
          <div class="flex">
            <div class="flex w-28 shrink-0 flex-col gap-0.5 border-r border-line p-1">
              <button v-for="f in facets" :key="f.key" type="button" class="h-7 rounded-md px-2 text-left text-13" :class="facet === f.key ? 'bg-hover text-ink' : 'text-muted hover:bg-hover'" @click="openFacet(f.key)">{{ f.label }}</button>
            </div>
            <div class="min-w-0 flex-1">
              <div v-if="facet === 'dates'" class="flex flex-col gap-2 p-3 text-13">
                <label class="flex items-center gap-2"><input v-model="(state.filters as any).overdue" type="checkbox" class="accent-[var(--accent)]" />{{ __('Overdue') }}</label>
                <fieldset class="flex flex-col gap-1">
                  <legend class="pb-1 text-meta text-muted">{{ __('Completion') }}</legend>
                  <label class="flex items-center gap-2"><input v-model="completed" type="radio" value="any" class="accent-[var(--accent)]" />{{ __('Any') }}</label>
                  <label class="flex items-center gap-2"><input v-model="completed" type="radio" value="yes" class="accent-[var(--accent)]" />{{ __('Completed') }}</label>
                  <label class="flex items-center gap-2"><input v-model="completed" type="radio" value="no" class="accent-[var(--accent)]" />{{ __('Not completed') }}</label>
                </fieldset>
                <label v-if="session.isManager" class="flex items-center gap-2"><input v-model="(state.filters as any).archived" type="checkbox" class="accent-[var(--accent)]" />{{ __('Archived') }}</label>
                <p class="pt-1 text-meta text-muted">{{ __('Created') }}</p>
                <div class="flex gap-1"><input v-model="(state.filters as any).created_from" type="date" class="w-full rounded border border-line bg-canvas px-1 text-meta" :aria-label="__('From')" /><input v-model="(state.filters as any).created_to" type="date" class="w-full rounded border border-line bg-canvas px-1 text-meta" :aria-label="__('To')" /></div>
                <p class="pt-1 text-meta text-muted">{{ __('Due date') }}</p>
                <div class="flex gap-1"><input v-model="(state.filters as any).due_from" type="date" class="w-full rounded border border-line bg-canvas px-1 text-meta" :aria-label="__('From')" /><input v-model="(state.filters as any).due_to" type="date" class="w-full rounded border border-line bg-canvas px-1 text-meta" :aria-label="__('To')" /></div>
              </div>
              <MenuList
                v-else
                :key="facet"
                :options="facetOptions"
                :selected="selectedOf(facet)"
                :searchable="['project', 'assigned_to', 'requested_by', 'task_type', 'tags'].includes(facet)"
                @pick="(v) => toggleValue(facet, v)"
                @search="(q) => ((facet === 'assigned_to' || facet === 'requested_by') && loadPeople(q), facet === 'tags' && loadTags(q))"
              />
            </div>
          </div>
        </Popover>
        <Popover v-if="sorts.length" :width="200" placement="bottom-end">
          <template #trigger>
            <Btn variant="ghost" size="sm" :aria-label="__('Sort')" :title="__('Sort')"><ArrowUpDown class="size-3.5" /><span class="hidden lg:inline">{{ __('Sort') }}</span></Btn>
          </template>
          <template #default="{ close }">
            <MenuList :options="sorts.map((s) => ({ value: s, label: __(sortLabels[s] || s) }))" :selected="state.sort" @pick="(v) => ((state.sort = v), close())" />
          </template>
        </Popover>
        <Popover v-if="columns && state.layout !== 'board'" :width="200" placement="bottom-end">
          <template #trigger>
            <Btn variant="ghost" size="sm" :aria-label="__('Columns')" :title="__('Columns')"><SlidersHorizontal class="size-3.5" /><span class="hidden lg:inline">{{ __('Columns') }}</span></Btn>
          </template>
          <div class="flex flex-col p-1" role="group" :aria-label="__('Columns')">
            <label v-for="c in ALL_COLUMNS" :key="c" class="flex h-8 cursor-pointer items-center gap-2 rounded-md px-2 text-13 hover:bg-hover">
              <input type="checkbox" :checked="columns.includes(c)" class="accent-[var(--accent)]" @change="toggleColumn(c)" />{{ __(COLUMN_LABELS[c]) }}
            </label>
          </div>
        </Popover>
        <Popover v-if="groups.length > 1" :width="190" placement="bottom-end">
          <template #trigger>
            <Btn variant="ghost" size="sm" :aria-label="__('Group')" :title="__('Group')"><Rows3 class="size-3.5" /><span class="hidden lg:inline">{{ __('Group') }}</span></Btn>
          </template>
          <template #default="{ close }">
            <MenuList :options="groups.map((g) => ({ value: g, label: __(groupLabels[g]) }))" :selected="state.group" @pick="(v) => ((state.group = v), close())" />
          </template>
        </Popover>
        <div v-if="layouts" class="ml-1 flex rounded-md bg-surface p-0.5" role="radiogroup" :aria-label="__('View')">
          <button type="button" role="radio" :aria-checked="state.layout === 'list'" class="inline-flex size-7 items-center justify-center rounded" :class="state.layout === 'list' ? 'bg-canvas text-ink shadow-sm' : 'text-muted'" :title="__('List')" @click="state.layout = 'list'"><LayoutList class="size-3.5" /></button>
          <button type="button" role="radio" :aria-checked="state.layout === 'board'" class="inline-flex size-7 items-center justify-center rounded" :class="state.layout === 'board' ? 'bg-canvas text-ink shadow-sm' : 'text-muted'" :title="__('Board')" @click="state.layout = 'board'"><Columns3 class="size-3.5" /></button>
        </div>
        <button type="button" class="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-ink" :title="__('Save view')" :aria-label="__('Save view')" @click="saveView"><Bookmark class="size-3.5" /></button>
      </div>
    </div>
    <div v-if="chips.length" class="flex flex-wrap items-center gap-1">
      <span v-for="c in chips" :key="c.key + (c.value || '')" class="inline-flex h-6 items-center gap-1 rounded-md border border-line bg-surface pr-1 pl-2 text-meta text-ink">
        {{ c.label }}
        <button type="button" class="rounded text-faint hover:text-ink" :aria-label="__('Remove filter')" @click="removeChip(c)"><X class="size-3" /></button>
      </span>
      <button type="button" class="ml-1 text-meta text-muted hover:text-ink" @click="emit('clear')">{{ __('Clear all') }}</button>
    </div>
  </div>
</template>
