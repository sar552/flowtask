<script setup lang="ts">
import { onMounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import { WifiOff } from '@lucide/vue'
import Sidebar from './Sidebar.vue'
import MobileNav from './MobileNav.vue'
import CommandPalette from './CommandPalette.vue'
import ShortcutHelp from './ShortcutHelp.vue'
import NotificationPanel from './NotificationPanel.vue'
import TaskDrawer from '@/components/task/TaskDrawer.vue'
import QuickCreate from '@/components/task/QuickCreate.vue'
import Toasts from '@/components/ui/Toasts.vue'
import PromptDialog from '@/components/ui/PromptDialog.vue'
import ImageViewer from '@/components/ui/ImageViewer.vue'
import SessionBanner from './SessionBanner.vue'
import TimerReview from './TimerReview.vue'
import { offline } from '@/lib/api'
import { connected } from '@/lib/realtime'
import { __ } from '@/lib/i18n'
import { useShortcuts } from '@/lib/shortcuts'
import { useSession } from '@/stores/session'
import { useProjects } from '@/stores/projects'
import { useCounts } from '@/stores/counts'
import { useViews } from '@/stores/views'
import { useNotifications } from '@/stores/notifications'
import { useTimer } from '@/stores/timer'
import { getBoot } from '@/lib/boot'
import { useUI } from '@/stores/ui'

const route = useRoute()
const session = useSession()
const ui = useUI()
const projects = useProjects()
const counts = useCounts()
const views = useViews()
const notifications = useNotifications()
const timer = useTimer()

onMounted(() => {
  // the page brought the first screen's data (A-21); only a missing part is asked for
  const start = getBoot().start || {}
  if (start.counts) counts.c = start.counts
  else counts.load()
  if (start.views) views.list = start.views
  else views.load()
  if (typeof start.unread === 'number') notifications.unread = start.unread
  else notifications.refreshCount()
  if (session.doesWork) {
    if (start.projects) projects.seed(start.projects)
    else projects.load()
    if (start.timer) timer.seed(start.timer)
    else timer.load()
  }
})
watch(() => route.fullPath, () => (ui.mobileMenu = false))

function anyDialog() {
  return ui.quickCreate.open || ui.help || !!ui.prompt || !!ui.viewer || !!document.querySelector('[role=dialog][aria-modal=true]')
}
function anyOverlay() {
  return ui.palette || anyDialog()
}
useShortcuts({
  c: () => {
    if (anyOverlay()) return false
    ui.openCreate()
  },
  '/': () => {
    if (anyOverlay()) return false
    // the page's own search box when it has one (and it is on screen), the search palette otherwise
    const own = document.querySelector<HTMLInputElement>('input[data-page-search]')
    own?.focus()
    if (!own || document.activeElement !== own) ui.palette = true
  },
  'mod+k': () => {
    if (ui.palette) ui.palette = false
    else if (!anyDialog()) ui.palette = true // never on top of Quick Create or a prompt
  },
  '?': () => {
    if (anyOverlay()) return false
    ui.help = true
  },
  escape: () => {
    if (ui.mobileMenu) ui.mobileMenu = false
    else return false
  },
})
</script>

<template>
  <div class="flex h-dvh overflow-hidden bg-canvas text-ink">
    <a href="#main" class="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[70] focus:rounded-md focus:bg-accent focus:px-3 focus:py-2 focus:text-on-accent">{{ __('Skip to content') }}</a>
    <div class="hidden shrink-0 md:block">
      <Sidebar />
    </div>
    <Transition name="fade">
      <div v-if="ui.mobileMenu" class="fixed inset-0 z-40 flex bg-[var(--overlay)] md:hidden" @pointerdown.self="ui.mobileMenu = false">
        <Sidebar mobile class="shadow-[var(--pop-shadow)]" />
      </div>
    </Transition>
    <main id="main" class="relative flex min-w-0 flex-1 flex-col pb-[calc(56px+env(safe-area-inset-bottom))] md:pb-0">
      <SessionBanner />
      <TimerReview v-if="session.doesWork" />
      <div v-if="offline || !connected" class="flex h-8 shrink-0 items-center justify-center gap-2 bg-warning/10 text-meta text-warning" role="status">
        <WifiOff class="size-3.5" />{{ offline ? __('No connection. Changes will fail until it is back.') : __('Live updates paused. Reconnecting…') }}
      </div>
      <RouterView v-slot="{ Component }">
        <component :is="Component" :key="route.path" />
      </RouterView>
    </main>
    <MobileNav />
    <TaskDrawer />
    <QuickCreate />
    <CommandPalette />
    <ShortcutHelp />
    <NotificationPanel />
    <PromptDialog />
    <ImageViewer />
    <Toasts />
  </div>
</template>
