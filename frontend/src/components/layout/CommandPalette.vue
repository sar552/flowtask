<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import {
  Activity, BarChart3, Calendar, CalendarClock, CircleAlert, FileText, FolderKanban, Inbox, Layers, ListChecks,
  Lock, Monitor, Moon, Plus, Search, Settings, Sun, SunMedium, Timer, Keyboard,
} from '@lucide/vue'
import Dialog from '@/components/ui/Dialog.vue'
import Kbd from '@/components/ui/Kbd.vue'
import StatusIcon from '@/components/task/StatusIcon.vue'
import { call } from '@/lib/api'
import { __ } from '@/lib/i18n'
import { useOpenTask } from '@/lib/nav'
import { useSession } from '@/stores/session'
import { useProjects } from '@/stores/projects'
import { useViews } from '@/stores/views'
import { useUI } from '@/stores/ui'
import type { Status } from '@/lib/types'

interface Hit { id: string; label: string; hint?: string; icon?: any; status?: Status; dot?: string; run: () => void }
interface Found { name: string; title: string; status: Status; project?: string | null }

const ui = useUI()
const session = useSession()
const projects = useProjects()
const views = useViews()
const router = useRouter()
const openTask = useOpenTask()
const q = ref('')
const active = ref(0)
const found = ref<Found[]>([])
const searching = ref(false)
const list = ref<HTMLElement | null>(null)
let timer: number | undefined
let seq = 0

watch(() => ui.palette, (v) => {
  if (v) {
    q.value = ''
    found.value = []
    active.value = 0
  }
})

watch(q, (text) => {
  active.value = 0
  window.clearTimeout(timer)
  const s = text.trim()
  if (s.length < 2) {
    found.value = []
    return
  }
  timer = window.setTimeout(async () => {
    const my = ++seq
    searching.value = true
    try {
      const rows = await call<Found[]>('tasks.search', { q: s, limit: 8 })
      if (my === seq) found.value = rows
    } catch {
      if (my === seq) found.value = []
    } finally {
      if (my === seq) searching.value = false
    }
  }, 180)
})

function go(path: string) {
  ui.palette = false
  router.push(path)
}

const commands = computed<Hit[]>(() => {
  const out: Hit[] = [
    { id: 'create', label: session.doesWork ? __('Create task') : __('New Request'), hint: 'C', icon: Plus, run: () => ((ui.palette = false), ui.openCreate()) },
  ]
  const pages: [string, string, any][] = session.doesWork
    ? [
        ...(session.isStaff ? [['/inbox', __('Inbox'), Inbox] as [string, string, any]] : []), ['/my', __('My Tasks'), ListChecks], ['/today', __('Today'), SunMedium],
        ['/upcoming', __('Upcoming'), CalendarClock], ['/overdue', __('Overdue'), CircleAlert], ['/tasks', __('All Tasks'), Layers],
        ['/calendar', __('Calendar'), Calendar], ['/activity', __('Activity'), Activity], ['/personal', __('Personal'), Lock],
        ['/requests', __('My Requests'), FileText], ['/projects', __('Projects'), FolderKanban], ['/time', __('Time'), Timer],
        ...(session.isStaff ? [['/reports', __('Reports'), BarChart3] as [string, string, any]] : []), ['/settings', __('Settings'), Settings],
      ]
    : [['/requests', __('My Requests'), FileText], ['/activity', __('Activity'), Activity], ['/settings', __('Settings'), Settings]]
  for (const [path, label, icon] of pages) out.push({ id: 'go' + path, label: __('Go to {0}', label), icon, run: () => go(path) })
  for (const p of projects.list) out.push({ id: 'p' + p.name, label: p.project_name, hint: __('Project'), dot: p.color, run: () => go(`/projects/${p.name}`) })
  for (const v of views.list) out.push({ id: 'v' + v.name, label: v.title, hint: __('Saved view'), icon: Layers, run: () => ((ui.palette = false), router.push(views.link(v))) })
  // whole phrases: a translated word cannot be lower-cased and glued into another sentence
  for (const [theme, label, icon] of [['Light', __('Switch to light theme'), Sun], ['Dark', __('Switch to dark theme'), Moon], ['System', __('Use the system theme'), Monitor]] as const)
    out.push({ id: 'theme' + theme, label, icon, run: () => ((ui.palette = false), session.setPref('theme', theme)) })
  out.push({ id: 'help', label: __('Keyboard shortcuts'), hint: '?', icon: Keyboard, run: () => ((ui.palette = false), (ui.help = true)) })
  return out
})

const hits = computed<Hit[]>(() => {
  const s = q.value.trim().toLowerCase()
  const tasks: Hit[] = found.value.map((t) => ({
    id: 't' + t.name,
    label: t.title,
    hint: t.name,
    status: t.status,
    run: () => ((ui.palette = false), openTask(t.name)),
  }))
  const cmds = s ? commands.value.filter((c) => c.label.toLowerCase().includes(s)) : commands.value.slice(0, 9)
  return [...tasks, ...cmds.slice(0, 12)]
})

function onKey(e: KeyboardEvent) {
  if (e.key === 'ArrowDown') {
    e.preventDefault()
    active.value = Math.min(active.value + 1, hits.value.length - 1)
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    active.value = Math.max(active.value - 1, 0)
  } else if (e.key === 'Enter') {
    e.preventDefault()
    hits.value[active.value]?.run()
  } else return
  nextTick(() => list.value?.querySelector(`[data-index="${active.value}"]`)?.scrollIntoView({ block: 'nearest' }))
}
</script>

<template>
  <Dialog :open="ui.palette" width="600px" top :label="__('Command palette')" @close="ui.palette = false">
    <div class="flex h-12 shrink-0 items-center gap-2.5 border-b border-line px-4">
      <Search class="size-4 shrink-0 text-faint" />
      <input
        v-model="q"
        autofocus
        role="combobox"
        aria-expanded="true"
        aria-controls="palette-list"
        :aria-activedescendant="hits[active] ? 'palette-' + hits[active].id : undefined"
        :placeholder="__('Search tasks or type a command')"
        class="h-full min-w-0 flex-1 bg-transparent text-body outline-none placeholder:text-faint"
        @keydown="onKey"
      />
      <span v-if="searching" class="size-3.5 animate-spin rounded-full border-2 border-line border-t-accent" aria-hidden="true" />
    </div>
    <ul id="palette-list" ref="list" role="listbox" class="max-h-[min(420px,60vh)] overflow-y-auto p-1.5">
      <li v-if="q.trim().length >= 2 && !searching && !found.length && !hits.length" class="px-3 py-6 text-center text-13 text-muted">{{ __('Nothing found') }}</li>
      <li
        v-for="(h, i) in hits"
        :id="'palette-' + h.id"
        :key="h.id"
        :data-index="i"
        role="option"
        :aria-selected="i === active"
        class="flex h-9 cursor-pointer items-center gap-2.5 rounded-md px-2.5 text-13"
        :class="i === active ? 'bg-hover text-ink' : 'text-muted'"
        @pointermove="active = i"
        @click="h.run()"
      >
        <StatusIcon v-if="h.status" :status="h.status" :size="15" />
        <span v-else-if="h.dot" class="mx-[3px] size-2.5 shrink-0 rounded-[3px]" :style="{ background: h.dot }" />
        <component :is="h.icon" v-else-if="h.icon" class="size-4 shrink-0" />
        <span class="min-w-0 flex-1 truncate" :class="i === active && 'text-ink'">{{ h.label }}</span>
        <Kbd v-if="h.hint && h.hint.length <= 2">{{ h.hint }}</Kbd>
        <span v-else-if="h.hint" class="shrink-0 font-mono text-meta text-faint">{{ h.hint }}</span>
      </li>
    </ul>
    <footer class="hidden items-center gap-3 border-t border-line px-4 py-2 text-meta text-faint sm:flex">
      <span class="flex items-center gap-1"><Kbd>↑</Kbd><Kbd>↓</Kbd>{{ __('to move') }}</span>
      <span class="flex items-center gap-1"><Kbd>↵</Kbd>{{ __('to open') }}</span>
      <span class="flex items-center gap-1"><Kbd>Esc</Kbd>{{ __('to close') }}</span>
    </footer>
  </Dialog>
</template>
