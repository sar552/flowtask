<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { Activity, Lock, MessageSquare } from '@lucide/vue'
import PageHeader from '@/components/layout/PageHeader.vue'
import StatusIcon from '@/components/task/StatusIcon.vue'
import Avatar from '@/components/ui/Avatar.vue'
import Btn from '@/components/ui/Btn.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import LoadError from '@/components/ui/LoadError.vue'
import { call } from '@/lib/api'
import { __ } from '@/lib/i18n'
import { describeActivity } from '@/lib/activity'
import { diffDays, formatDay, isoDay, relative, toMoment, today, weekdayName } from '@/lib/dates'
import { plainText } from '@/lib/text'
import { useOpenTask } from '@/lib/nav'
import { onRealtime } from '@/lib/realtime'
import { useTasks } from '@/stores/tasks'
import { useProjects } from '@/stores/projects'
import { useUI } from '@/stores/ui'
import type { Status, UserCard } from '@/lib/types'

interface FeedItem {
  kind: 'activity' | 'comment' | 'note'
  name: string
  task: string
  task_title: string
  task_status: Status
  owner: string
  creation: string
  activity_type?: string
  from_value?: string | null
  to_value?: string | null
  reason?: string | null
  content?: string
}

const store = useTasks()
const projects = useProjects()
const openTask = useOpenTask()
const items = ref<FeedItem[]>([])
const hasMore = ref(false)
const loading = ref(true)
const loadingMore = ref(false)
const mine = ref(false)
const error = shallowRef<unknown>(null)
type Feed = { items: FeedItem[]; has_more: boolean; users: Record<string, UserCard> }
const key = (i: FeedItem) => i.kind + i.name
const who = (u: string) => store.users[u]?.full_name || u

async function fetchFeed(before?: string) {
  const res = await call<Feed>('comments.activity_feed', { limit: 40, mine: mine.value ? 1 : 0, before })
  store.addUsers(res.users)
  return res
}

/** First page, or the next one: pages follow the oldest item shown, so new rows do not shift them. */
async function load(more = false) {
  more ? (loadingMore.value = true) : (loading.value = true)
  try {
    const res = await fetchFeed(more ? items.value[items.value.length - 1]?.creation : undefined)
    const seen = new Set(items.value.map(key))
    items.value = more ? [...items.value, ...res.items.filter((i) => !seen.has(key(i)))] : res.items
    hasMore.value = res.has_more
    error.value = null
  } catch (e) {
    if (more) useUI().error(e)
    else error.value = e
  } finally {
    loading.value = false
    loadingMore.value = false
  }
}
/** Live updates add the newest rows on top and keep the pages already opened. */
async function refreshTop() {
  if (!items.value.length) return load()
  try {
    const res = await fetchFeed()
    const seen = new Set(items.value.map(key))
    const fresh = res.items.filter((i) => !seen.has(key(i)))
    if (fresh.length) items.value = [...fresh, ...items.value]
  } catch {
    /* the banner already says the connection is down */
  }
}
watch(mine, () => ((items.value = []), load()), { immediate: true })
let timer: number | undefined
const off = onRealtime('flowtask', () => {
  window.clearTimeout(timer)
  timer = window.setTimeout(refreshTop, 1500)
})
onBeforeUnmount(() => {
  off()
  window.clearTimeout(timer)
})

const groups = computed(() => {
  const out: { day: string; label: string; items: FeedItem[] }[] = []
  const now = today()
  for (const i of items.value) {
    const day = isoDay(toMoment(i.creation))
    let g = out[out.length - 1]
    if (!g || g.day !== day) {
      const diff = diffDays(now, day)
      const label = diff === 0 ? __('Today') : diff === 1 ? __('Yesterday') : `${weekdayName(day)}, ${formatDay(day)}`
      g = { day, label, items: [] }
      out.push(g)
    }
    g.items.push(i)
  }
  return out
})
const line = (i: FeedItem) =>
  i.kind === 'activity' ? describeActivity(i, who, (p) => projects.map[p]?.project_name || p) : i.kind === 'note' ? __('added an internal note') : __('commented')
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <PageHeader :title="__('Activity')">
      <template #icon><Activity class="hidden size-4 shrink-0 text-faint sm:block" /></template>
      <template #actions>
        <div class="flex rounded-md bg-surface p-0.5" role="radiogroup" :aria-label="__('Show')">
          <button type="button" role="radio" :aria-checked="!mine" class="h-7 rounded px-2.5 text-13" :class="!mine ? 'bg-canvas font-medium text-ink shadow-sm' : 'text-muted'" @click="mine = false">{{ __('Everyone') }}</button>
          <button type="button" role="radio" :aria-checked="mine" class="h-7 rounded px-2.5 text-13" :class="mine ? 'bg-canvas font-medium text-ink shadow-sm' : 'text-muted'" @click="mine = true">{{ __('Mine') }}</button>
        </div>
      </template>
    </PageHeader>
    <div class="min-h-0 flex-1 overflow-y-auto">
      <div class="mx-auto max-w-[760px] px-3 py-4 sm:px-6">
        <div v-if="loading && !items.length" class="space-y-3" aria-hidden="true"><div v-for="i in 8" :key="i" class="skeleton h-11" /></div>
        <LoadError v-else-if="error && !items.length" :error="error" @retry="load()" />
        <EmptyState v-else-if="!items.length" :icon="Activity" :title="mine ? __('You have no activity yet.') : __('No activity yet.')" />
        <section v-for="g in groups" :key="g.day" class="mb-5">
          <h2 class="sticky top-0 z-[1] bg-canvas py-2 text-meta font-medium text-faint">{{ g.label }}</h2>
          <ol class="flex flex-col">
            <li v-for="i in g.items" :key="i.kind + i.name" class="flex gap-3 rounded-md px-2 py-2 hover:bg-hover/60">
              <Avatar :user="store.users[i.owner]" :name="i.owner" :size="24" class="mt-0.5" />
              <div class="min-w-0 flex-1 text-13">
                <p class="text-muted">
                  <span class="font-medium text-ink">{{ who(i.owner) }}</span> {{ line(i) }}
                  <span class="text-faint">· {{ relative(i.creation) }}</span>
                </p>
                <button type="button" class="mt-0.5 flex max-w-full items-center gap-1.5 text-left hover:underline" @click="openTask(i.task)">
                  <StatusIcon :status="i.task_status" :size="13" />
                  <span class="shrink-0 font-mono text-meta text-faint">{{ i.task }}</span>
                  <span class="truncate text-ink">{{ i.task_title }}</span>
                </button>
                <p v-if="i.content" class="mt-1 line-clamp-2 flex gap-1.5 text-muted" :class="i.kind === 'note' && 'text-warning'">
                  <component :is="i.kind === 'note' ? Lock : MessageSquare" class="mt-0.5 size-3 shrink-0" />{{ plainText(i.content, store.users) }}
                </p>
                <p v-else-if="i.reason" class="mt-1 text-muted">“{{ i.reason }}”</p>
              </div>
            </li>
          </ol>
        </section>
        <div v-if="hasMore" class="flex justify-center pb-8"><Btn size="sm" variant="ghost" :loading="loadingMore" @click="load(true)">{{ __('Show more') }}</Btn></div>
      </div>
    </div>
  </div>
</template>
