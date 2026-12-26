<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import {
  ArrowLeft, Bell, BarChart3, Bookmark, Calendar, CalendarClock, CalendarDays, ChevronsLeft, ChevronsRight, CircleAlert,
  Inbox, Layers, ListChecks, Lock, LogOut, Monitor, Moon, Plus, Settings, Star, Sun, SunMedium, Activity, FileText, Timer, X,
} from '@lucide/vue'
import { logout } from '@/lib/api'
import Avatar from '@/components/ui/Avatar.vue'
import Popover from '@/components/ui/Popover.vue'
import MenuList from '@/components/ui/MenuList.vue'
import Kbd from '@/components/ui/Kbd.vue'
import ProjectDialog from './ProjectDialog.vue'
import ProjectIcon from './ProjectIcon.vue'
import { __ } from '@/lib/i18n'
import { defaultLayout, parseListQuery } from '@/lib/useListState'
import { useSession } from '@/stores/session'
import { useProjects } from '@/stores/projects'
import { useCounts } from '@/stores/counts'
import { useViews } from '@/stores/views'
import { useNotifications } from '@/stores/notifications'
import { useUI } from '@/stores/ui'

const props = defineProps<{ mobile?: boolean }>()
const route = useRoute()
const session = useSession()
const projects = useProjects()
const counts = useCounts()
const views = useViews()
const notifications = useNotifications()
const ui = useUI()
const projectDialog = ref(false)
const LOGO = '/assets/flowtask/images/logo.svg'
const collapsed = computed(() => !props.mobile && !!session.prefs.sidebar_collapsed)

interface Item { to: string; label: string; icon: any; count?: number; alert?: boolean }
const primary = computed<Item[]>(() => {
  const c = counts.c
  if (!session.doesWork)
    return [
      { to: '/requests', label: __('My Requests'), icon: FileText, count: c.requests_waiting, alert: !!c.requests_waiting },
      { to: '/activity', label: __('Activity'), icon: Activity },
    ]
  return [
    // the Inbox is the developers' triage; a worker sees only their own tasks
    ...(session.isStaff ? [{ to: '/inbox', label: __('Inbox'), icon: Inbox, count: c.inbox }] : []),
    { to: '/my', label: __('My Tasks'), icon: ListChecks, count: c.my },
    { to: '/today', label: __('Today'), icon: SunMedium, count: c.today },
    { to: '/upcoming', label: __('Upcoming'), icon: CalendarClock },
    { to: '/overdue', label: __('Overdue'), icon: CircleAlert, count: c.overdue, alert: !!c.overdue },
    { to: '/tasks', label: __('All Tasks'), icon: Layers },
    { to: '/calendar', label: __('Calendar'), icon: Calendar },
    { to: '/activity', label: __('Activity'), icon: Activity },
  ]
})
const secondary = computed<Item[]>(() =>
  session.doesWork
    ? [
        { to: '/personal', label: __('Personal'), icon: Lock },
        { to: '/requests', label: __('My Requests'), icon: FileText, count: counts.c.requests_waiting },
        { to: '/time', label: __('Time'), icon: Timer },
        ...(session.isStaff ? [{ to: '/reports', label: __('Reports'), icon: BarChart3 }] : []),
      ]
    : [],
)
const favoriteViews = computed(() => views.list.filter((v) => v.is_favorite))
const otherViews = computed(() => views.list.filter((v) => !v.is_favorite))
const themeIcon = computed(() => (session.prefs.theme === 'Dark' ? Moon : session.prefs.theme === 'Light' ? Sun : Monitor))
const themeLabel = computed(() => ({ System: __('System theme'), Light: __('Light theme'), Dark: __('Dark theme') })[session.prefs.theme])

function isActive(to: string) {
  return route.path === to || (to !== '/' && route.path.startsWith(to + '/'))
}
function close() {
  if (props.mobile) ui.mobileMenu = false
}
function create() {
  close()
  ui.openCreate()
}
/** Same filters whatever order the URL lists them in; an open task (?task=) does not count. */
function sameQuery(a: Record<string, unknown>, b: Record<string, unknown>) {
  const norm = (q: Record<string, unknown>) => JSON.stringify(Object.keys(q).filter((k) => k !== 'task' && q[k] !== undefined && q[k] !== '').sort().map((k) => [k, String(q[k])]))
  return norm(a) === norm(b)
}
function viewActive(v: ReturnType<typeof views.link>) {
  return route.path === v.path && sameQuery(route.query, v.query)
}
function viewOptions(v: (typeof views.list)[number]) {
  const group = v.is_favorite ? favoriteViews.value : otherViews.value
  const i = group.indexOf(v)
  const link = views.link(v)
  return [
    { value: 'favorite', label: v.is_favorite ? __('Remove from favorites') : __('Add to favorites') },
    { value: 'rename', label: __('Rename') },
    // on the view's own page with other filters set: keep them in the view
    ...(route.path === link.path && !viewActive(link) ? [{ value: 'update', label: __('Update with current filters') }] : []),
    ...(i > 0 ? [{ value: 'up', label: __('Move up') }] : []),
    ...(i < group.length - 1 ? [{ value: 'down', label: __('Move down') }] : []),
    { value: 'delete', label: __('Delete view'), danger: true },
  ]
}
async function onViewMenu(v: (typeof views.list)[number], action: string) {
  // the store shows a message and puts things back if the server refuses
  if (action === 'favorite') views.toggleFavorite(v).catch(() => undefined)
  else if (action === 'delete') views.remove(v.name).catch(() => undefined)
  else if (action === 'up' || action === 'down') views.move(v, action === 'up' ? -1 : 1).catch(() => undefined)
  else if (action === 'update') {
    const s = parseListQuery(route.query, { layout: defaultLayout(route.path) })
    views.updateQuery(v, { route: route.path, search: s.search, sort: s.sort, group: s.group, filters: s.filters }, s.layout).catch(() => undefined)
  }
  else if (action === 'rename') {
    const title = await ui.ask({ title: __('Rename view'), placeholder: v.title, needText: true, confirmLabel: __('Rename') })
    if (title && title !== v.title) views.rename(v, title).catch(() => undefined)
  }
}
</script>

<template>
  <nav
    class="flex h-full flex-col bg-sidebar text-13"
    :class="[mobile ? 'w-[min(300px,86vw)]' : collapsed ? 'w-14' : 'w-[232px]', !mobile && 'border-r border-line']"
    :aria-label="__('Main navigation')"
  >
    <div class="flex h-14 shrink-0 items-center gap-2 px-3" :class="collapsed && 'justify-center px-0'">
      <!-- someone who came from the main Frappe/ERPNext system goes back the way people expect: top left -->
      <a
        v-if="session.user.desk"
        href="/desk"
        class="-ml-1 inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-ink"
        :class="collapsed && 'ml-0'"
        :title="__('Back to the main system')"
        :aria-label="__('Back to the main system')"
      ><ArrowLeft class="size-4" /></a>
      <img v-if="!(collapsed && session.user.desk)" :src="LOGO" alt="" class="size-6 shrink-0" />
      <div v-if="!collapsed" class="min-w-0 flex-1">
        <p class="truncate text-body font-semibold leading-tight">FlowTask</p>
        <p v-if="session.settings.workspace_name && session.settings.workspace_name !== 'FlowTask'" class="truncate text-meta text-faint">{{ session.settings.workspace_name }}</p>
      </div>
      <button v-if="mobile" type="button" class="inline-flex size-8 items-center justify-center rounded-md text-muted hover:bg-hover" :aria-label="__('Close menu')" @click="close"><X class="size-4" /></button>
    </div>

    <div class="px-2 pb-2" :class="collapsed && 'px-2'">
      <button
        type="button"
        class="flex h-8 w-full items-center gap-2 rounded-md bg-accent px-2.5 font-medium text-on-accent transition-colors hover:bg-accent-hover"
        :class="collapsed && 'justify-center px-0'"
        :title="session.doesWork ? __('New Task') : __('New Request')"
        @click="create"
      >
        <Plus class="size-4 shrink-0" />
        <span v-if="!collapsed" class="flex-1 text-left">{{ session.doesWork ? __('New Task') : __('New Request') }}</span>
        <Kbd v-if="!collapsed && !mobile" class="!border-white/25 !bg-white/10 !text-on-accent">C</Kbd>
      </button>
    </div>

    <div class="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-2 pb-3">
      <ul class="flex flex-col gap-px">
        <li v-for="item in primary" :key="item.to">
          <RouterLink
            :to="item.to"
            class="group flex h-8 items-center gap-2.5 rounded-md px-2.5 transition-colors"
            :class="[isActive(item.to) ? 'bg-hover font-medium text-ink' : 'text-muted hover:bg-hover hover:text-ink', collapsed && 'justify-center px-0']"
            :title="collapsed ? item.label : undefined"
            :aria-current="isActive(item.to) ? 'page' : undefined"
            @click="close"
          >
            <component :is="item.icon" class="size-4 shrink-0" />
            <span v-if="!collapsed" class="flex-1 truncate">{{ item.label }}</span>
            <span v-if="!collapsed && item.count" class="text-meta tabular" :class="item.alert ? 'text-danger' : 'text-faint'">{{ item.count }}</span>
          </RouterLink>
        </li>
      </ul>

      <ul v-if="secondary.length" class="flex flex-col gap-px">
        <li v-for="item in secondary" :key="item.to">
          <RouterLink
            :to="item.to"
            class="flex h-8 items-center gap-2.5 rounded-md px-2.5 transition-colors"
            :class="[isActive(item.to) ? 'bg-hover font-medium text-ink' : 'text-muted hover:bg-hover hover:text-ink', collapsed && 'justify-center px-0']"
            :title="collapsed ? item.label : undefined"
            @click="close"
          >
            <component :is="item.icon" class="size-4 shrink-0" />
            <span v-if="!collapsed" class="flex-1 truncate">{{ item.label }}</span>
            <span v-if="!collapsed && item.count" class="text-meta text-faint tabular">{{ item.count }}</span>
          </RouterLink>
        </li>
      </ul>

      <section v-if="!collapsed && (projects.favorites.length || favoriteViews.length)">
        <h3 class="flex h-7 items-center px-2.5 text-meta font-medium text-faint">{{ __('Favorites') }}</h3>
        <ul class="flex flex-col gap-px">
          <li v-for="p in projects.favorites" :key="'p' + p.name">
            <RouterLink :to="`/projects/${p.name}`" class="flex h-8 items-center gap-2.5 rounded-md px-2.5" :class="isActive(`/projects/${p.name}`) ? 'bg-hover font-medium text-ink' : 'text-muted hover:bg-hover hover:text-ink'" @click="close">
              <ProjectIcon :icon="p.icon" :color="p.color" :size="14" />
              <span class="flex-1 truncate">{{ p.project_name }}</span>
            </RouterLink>
          </li>
          <li v-for="v in favoriteViews" :key="'v' + v.name" class="group relative">
            <RouterLink :to="views.link(v)" class="flex h-8 items-center gap-2.5 rounded-md pr-8 pl-2.5" :class="viewActive(views.link(v)) ? 'bg-hover font-medium text-ink' : 'text-muted hover:bg-hover hover:text-ink'" @click="close">
              <Star class="size-3.5 shrink-0 fill-current text-warning" />
              <span class="flex-1 truncate">{{ v.title }}</span>
            </RouterLink>
            <div class="absolute top-1 right-1 [@media(hover:hover)]:hidden group-focus-within:block group-hover:block">
              <Popover :width="190" placement="bottom-end">
                <template #trigger><button type="button" class="inline-flex size-6 items-center justify-center rounded text-faint hover:bg-surface hover:text-ink" :aria-label="__('View options')">⋯</button></template>
                <template #default="{ close: done }">
                  <MenuList :options="viewOptions(v)" @pick="(a) => (done(), onViewMenu(v, a))" />
                </template>
              </Popover>
            </div>
          </li>
        </ul>
      </section>

      <!-- a worker cannot create projects: the section shows only when they are a member of one -->
      <section v-if="(session.isStaff || projects.list.length) && !collapsed">
        <h3 class="group flex h-7 items-center px-2.5 text-meta font-medium text-faint">
          <RouterLink to="/projects" class="flex-1 hover:text-ink" @click="close">{{ __('Projects') }}</RouterLink>
          <button v-if="session.isStaff" type="button" class="inline-flex size-6 items-center justify-center rounded text-faint hover:bg-hover hover:text-ink" :aria-label="__('New project')" :title="__('New project')" @click="projectDialog = true"><Plus class="size-3.5" /></button>
        </h3>
        <ul class="flex flex-col gap-px">
          <li v-for="p in projects.list" :key="p.name">
            <RouterLink :to="`/projects/${p.name}`" class="flex h-8 items-center gap-2.5 rounded-md px-2.5" :class="isActive(`/projects/${p.name}`) ? 'bg-hover font-medium text-ink' : 'text-muted hover:bg-hover hover:text-ink'" @click="close">
              <ProjectIcon :icon="p.icon" :color="p.color" :size="14" />
              <span class="flex-1 truncate">{{ p.project_name }}</span>
              <span v-if="p.progress?.open" class="text-meta text-faint tabular">{{ p.progress.open }}</span>
            </RouterLink>
          </li>
          <li v-if="session.isStaff && projects.loaded && !projects.list.length">
            <button type="button" class="flex h-8 w-full items-center gap-2.5 rounded-md px-2.5 text-faint hover:bg-hover hover:text-ink" @click="projectDialog = true"><Plus class="size-3.5" />{{ __('Create a project') }}</button>
          </li>
        </ul>
      </section>

      <section v-if="!collapsed && otherViews.length">
        <h3 class="flex h-7 items-center px-2.5 text-meta font-medium text-faint">{{ __('Saved views') }}</h3>
        <ul class="flex flex-col gap-px">
          <li v-for="v in otherViews" :key="v.name" class="group relative">
            <RouterLink :to="views.link(v)" class="flex h-8 items-center gap-2.5 rounded-md pr-8 pl-2.5" :class="viewActive(views.link(v)) ? 'bg-hover font-medium text-ink' : 'text-muted hover:bg-hover hover:text-ink'" @click="close">
              <Bookmark class="size-3.5 shrink-0" />
              <span class="flex-1 truncate">{{ v.title }}</span>
            </RouterLink>
            <div class="absolute top-1 right-1 [@media(hover:hover)]:hidden group-focus-within:block group-hover:block">
              <Popover :width="190" placement="bottom-end">
                <template #trigger><button type="button" class="inline-flex size-6 items-center justify-center rounded text-faint hover:bg-surface hover:text-ink" :aria-label="__('View options')">⋯</button></template>
                <template #default="{ close: done }">
                  <MenuList :options="viewOptions(v)" @pick="(a) => (done(), onViewMenu(v, a))" />
                </template>
              </Popover>
            </div>
          </li>
        </ul>
      </section>
    </div>

    <div class="flex shrink-0 flex-col gap-px border-t border-line p-2">
      <button type="button" class="flex h-8 items-center gap-2.5 rounded-md px-2.5 text-muted hover:bg-hover hover:text-ink" :class="collapsed && 'justify-center px-0'" :title="__('Notifications')" @click="((ui.notifications = true), close())">
        <span class="relative"><Bell class="size-4" /><span v-if="notifications.unread && collapsed" class="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-accent" /></span>
        <span v-if="!collapsed" class="flex-1 text-left">{{ __('Notifications') }}</span>
        <span v-if="!collapsed && notifications.unread" class="rounded-full bg-accent px-1.5 text-[11px] font-semibold leading-4 text-on-accent tabular">{{ notifications.unread > 99 ? '99+' : notifications.unread }}</span>
      </button>
      <RouterLink to="/settings" class="flex h-8 items-center gap-2.5 rounded-md px-2.5" :class="[isActive('/settings') ? 'bg-hover font-medium text-ink' : 'text-muted hover:bg-hover hover:text-ink', collapsed && 'justify-center px-0']" :title="__('Settings')" @click="close">
        <Settings class="size-4" /><span v-if="!collapsed">{{ __('Settings') }}</span>
      </RouterLink>
      <div class="mt-1 flex items-center gap-1" :class="collapsed && 'flex-col'">
        <RouterLink to="/settings" class="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-md px-1.5 hover:bg-hover" :class="collapsed && 'justify-center px-0'" :title="session.user.full_name" @click="close">
          <Avatar :user="session.user" :size="22" />
          <span v-if="!collapsed" class="truncate text-13 text-ink">{{ session.user.full_name }}</span>
        </RouterLink>
        <button type="button" class="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-ink" :title="themeLabel" :aria-label="themeLabel" @click="session.cycleTheme()"><component :is="themeIcon" class="size-4" /></button>
        <button type="button" class="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-ink" :title="__('Log out')" :aria-label="__('Log out')" @click="logout()"><LogOut class="size-4" /></button>
        <button v-if="!mobile" type="button" class="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-ink" :title="collapsed ? __('Expand sidebar') : __('Collapse sidebar')" :aria-label="collapsed ? __('Expand sidebar') : __('Collapse sidebar')" @click="session.setPref('sidebar_collapsed', collapsed ? 0 : 1)">
          <component :is="collapsed ? ChevronsRight : ChevronsLeft" class="size-4" />
        </button>
      </div>
    </div>
    <ProjectDialog :open="projectDialog" @close="projectDialog = false" />
  </nav>
</template>
