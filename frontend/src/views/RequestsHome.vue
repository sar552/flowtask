<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { CircleCheck, FileText, HelpCircle, MessageSquare, Paperclip, Plus, Search } from '@lucide/vue'
import PageHeader from '@/components/layout/PageHeader.vue'
import StatusIcon from '@/components/task/StatusIcon.vue'
import TypeIcon from '@/components/task/TypeIcon.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import Btn from '@/components/ui/Btn.vue'
import RowSkeleton from '@/components/ui/RowSkeleton.vue'
import LoadError from '@/components/ui/LoadError.vue'
import { call } from '@/lib/api'
import { __ } from '@/lib/i18n'
import { relative } from '@/lib/dates'
import { useOpenTask } from '@/lib/nav'
import { useTaskList } from '@/lib/useTaskList'
import { useTasks } from '@/stores/tasks'
import { useSession } from '@/stores/session'
import { useUI } from '@/stores/ui'
import type { Status, TaskPage } from '@/lib/types'
import { fileCount } from '@/lib/counts'

/** The employee's home: what needs them, what is in progress, what is finished. */
const route = useRoute()
const router = useRouter()
const store = useTasks()
const session = useSession()
const ui = useUI()
const openTask = useOpenTask()
const tabs = [
  { key: 'active', label: 'Active', view: 'requests_active' },
  { key: 'completed', label: 'Completed', view: 'requests_completed' },
  { key: 'all', label: 'All', view: 'requests' },
] as const
const tab = computed(() => tabs.find((t) => t.key === route.query.tab) || tabs[0])
const search = ref(typeof route.query.q === 'string' ? route.query.q : '')
const debounced = ref(search.value)
let timer: number | undefined
watch(search, (v) => {
  window.clearTimeout(timer)
  timer = window.setTimeout(() => {
    debounced.value = v.trim()
    router.replace({ query: { ...route.query, q: debounced.value || undefined } })
  }, 250)
})
const query = computed(() => ({ view: tab.value.view, search: debounced.value }))
const list = useTaskList(query)
const waiting = ref<string[]>([])
const waitingLoaded = ref(false)
const waitingError = ref<unknown>(null)

async function loadWaiting() {
  try {
    waiting.value = store.absorb(await call<TaskPage>('tasks.requests_waiting'))
    waitingError.value = null
  } catch (e) {
    waitingError.value = e
  } finally {
    waitingLoaded.value = true
  }
}
loadWaiting()
const off = store.subscribe((_n, e) => (e === 'changed' || e === 'updated' || e === 'created') && loadWaiting())
onBeforeUnmount(() => {
  off()
  // leaving within 250 ms of typing must not write this page's search onto the next page
  window.clearTimeout(timer)
})

const STATUS_TEXT: Record<Status, string> = {
  Inbox: 'Received',
  'To Do': 'Accepted',
  'In Progress': 'In Progress',
  Waiting: 'Waiting',
  'In Review': 'In Review',
  Done: 'Done',
  Cancelled: 'Cancelled',
}
function setTab(key: string) {
  router.replace({ query: { ...route.query, tab: key === 'active' ? undefined : key } })
}
async function confirm(name: string) {
  try {
    await store.action(name, 'confirm')
    ui.toast(__('Thank you! The request is closed.'), 'success')
    loadWaiting()
  } catch (e) {
    ui.error(e)
  }
}
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <PageHeader :title="__('My Requests')">
      <template #icon><FileText class="hidden size-4 shrink-0 text-faint sm:block" /></template>
    </PageHeader>
    <div class="min-h-0 flex-1 overflow-y-auto">
      <div class="mx-auto flex max-w-[860px] flex-col gap-6 px-3 py-5 sm:px-6 sm:py-8">
        <div class="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p class="text-title font-semibold tracking-[-0.02em]">{{ __('Hello, {0}', session.user.full_name.split(' ')[0]) }}</p>
            <p class="mt-0.5 text-13 text-muted">{{ __('Describe a problem or an idea; the developers will take it from there.') }}</p>
          </div>
          <Btn variant="primary" @click="ui.openCreate()"><Plus class="size-4" />{{ __('New Request') }}</Btn>
        </div>

        <section v-if="waitingError && !waiting.length" class="rounded-lg border border-line">
          <h2 class="flex h-10 items-center gap-2 px-4 text-13 font-medium text-muted"><HelpCircle class="size-4" />{{ __('Waiting for your response') }}</h2>
          <LoadError compact :error="waitingError" @retry="loadWaiting" />
        </section>
        <section v-if="waiting.length" class="overflow-hidden rounded-lg border border-warning/40">
          <h2 class="flex h-10 items-center gap-2 bg-warning/10 px-4 text-13 font-medium text-warning"><HelpCircle class="size-4" />{{ __('Waiting for your response') }}<span class="font-normal tabular">{{ waiting.length }}</span></h2>
          <ul>
            <li v-for="n in waiting" :key="n" class="flex items-center gap-3 border-t border-line px-4 py-2.5">
              <template v-if="store.byName[n]">
                <StatusIcon :status="store.byName[n].status" />
                <button type="button" class="min-w-0 flex-1 text-left" @click="openTask(n)">
                  <span class="block truncate text-body text-ink">{{ store.byName[n].title }}</span>
                  <span class="text-meta text-muted">{{ store.byName[n].status === 'Done' ? __('Work is done. Please check and confirm.') : __('The developer asked a question.') }}</span>
                </button>
                <Btn v-if="store.byName[n].status === 'Done'" size="sm" @click="confirm(n)"><CircleCheck class="size-3.5 text-success" />{{ __('Confirm') }}</Btn>
                <Btn v-else size="sm" @click="openTask(n)">{{ __('Reply') }}</Btn>
              </template>
            </li>
          </ul>
        </section>

        <section class="flex flex-col">
          <div class="flex flex-wrap items-center gap-2 border-b border-line pb-2">
            <div class="flex gap-0.5" role="tablist">
              <button v-for="t in tabs" :key="t.key" type="button" role="tab" :aria-selected="tab.key === t.key" class="h-8 rounded-md px-3 text-13" :class="tab.key === t.key ? 'bg-hover font-medium text-ink' : 'text-muted hover:text-ink'" @click="setTab(t.key)">{{ __(t.label) }}</button>
            </div>
            <label class="relative ml-auto flex h-8 w-full items-center sm:w-56">
              <Search class="pointer-events-none absolute left-2.5 size-3.5 text-faint" />
              <input v-model="search" type="search" data-page-search :placeholder="__('Search requests')" :aria-label="__('Search requests')" class="h-8 w-full rounded-md bg-surface pr-2 pl-8 text-13 outline-none placeholder:text-faint focus:ring-1 focus:ring-line-strong" />
            </label>
          </div>
          <RowSkeleton v-if="list.loading.value && !list.names.value.length" :rows="4" />
          <LoadError v-else-if="list.error.value && !list.names.value.length" :error="list.error.value" @retry="list.load()" />
          <EmptyState v-else-if="!list.names.value.length" :icon="FileText" :title="debounced ? __('No requests match your search.') : __('No requests yet.')" :text="debounced ? undefined : __('Press New Request to send your first one.')" />
          <ul v-else>
            <li v-for="n in list.names.value" :key="n">
              <button v-if="store.byName[n]" type="button" class="group flex w-full items-center gap-3 border-b border-line px-1 py-3 text-left hover:bg-hover/60 sm:px-2" @click="openTask(n)">
                <StatusIcon :status="store.byName[n].status" />
                <span class="min-w-0 flex-1">
                  <span class="flex items-center gap-2">
                    <TypeIcon :type="store.byName[n].task_type" />
                    <span class="truncate text-body text-ink">{{ store.byName[n].title }}</span>
                  </span>
                  <span class="mt-0.5 flex flex-wrap items-center gap-x-2 text-meta text-muted">
                    <span class="font-mono text-faint">{{ n }}</span>
                    <span>{{ __(STATUS_TEXT[store.byName[n].status]) }}</span>
                    <span>· {{ relative(store.byName[n].modified) }}</span>
                    <span v-if="store.byName[n].assigned_to" class="truncate">· {{ store.users[store.byName[n].assigned_to!]?.full_name }}</span>
                  </span>
                </span>
                <span class="flex shrink-0 items-center gap-2 text-meta text-faint">
                  <span v-if="store.byName[n].comments" class="inline-flex items-center gap-0.5 tabular"><MessageSquare class="size-3" />{{ store.byName[n].comments }}</span>
                  <span v-if="fileCount(store.byName[n])" class="inline-flex items-center gap-0.5 tabular"><Paperclip class="size-3" />{{ fileCount(store.byName[n]) }}</span>
                </span>
              </button>
            </li>
          </ul>
          <Btn v-if="list.hasMore.value" class="mt-3 self-center" size="sm" variant="ghost" :loading="list.loadingMore.value" @click="list.loadMore()">{{ __('Show more') }}</Btn>
        </section>
      </div>
    </div>
  </div>
</template>
