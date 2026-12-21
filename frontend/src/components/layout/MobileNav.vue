<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { Activity, Bell, FileText, Inbox, ListChecks, Menu, Plus, SunMedium } from '@lucide/vue'
import { __ } from '@/lib/i18n'
import { useSession } from '@/stores/session'
import { useCounts } from '@/stores/counts'
import { useNotifications } from '@/stores/notifications'
import { useUI } from '@/stores/ui'

const route = useRoute()
const session = useSession()
const counts = useCounts()
const notifications = useNotifications()
const ui = useUI()

const tabs = computed(() =>
  session.isStaff
    ? [
        { to: '/inbox', label: __('Inbox'), icon: Inbox, count: counts.c.inbox },
        { to: '/my', label: __('My Tasks'), icon: ListChecks, count: counts.c.my },
      ]
    : session.isWorker
    ? [
        { to: '/my', label: __('My Tasks'), icon: ListChecks, count: counts.c.my },
        { to: '/today', label: __('Today'), icon: SunMedium, count: counts.c.today },
      ]
    : [
        { to: '/requests', label: __('Requests'), icon: FileText, count: counts.c.requests_waiting },
        { to: '/activity', label: __('Activity'), icon: Activity, count: 0 },
      ],
)
</script>

<template>
  <nav class="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-canvas/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden" :aria-label="__('Main navigation')">
    <ul class="grid h-14 grid-cols-5 text-[11px]">
      <li v-for="t in tabs" :key="t.to">
        <RouterLink :to="t.to" class="flex h-full flex-col items-center justify-center gap-0.5" :class="route.path === t.to ? 'text-ink' : 'text-faint'" :aria-current="route.path === t.to ? 'page' : undefined">
          <span class="relative"><component :is="t.icon" class="size-5" /><span v-if="t.count" class="absolute -top-1 -right-2.5 rounded-full bg-accent px-1 text-[10px] font-semibold leading-[14px] text-on-accent tabular">{{ t.count > 99 ? '99+' : t.count }}</span></span>
          {{ t.label }}
        </RouterLink>
      </li>
      <li class="flex items-center justify-center">
        <button type="button" class="inline-flex size-11 items-center justify-center rounded-full bg-accent text-on-accent shadow-[0_6px_16px_-6px_var(--accent)] active:scale-95" :aria-label="session.isStaff ? __('New Task') : __('New Request')" @click="ui.openCreate()"><Plus class="size-5" /></button>
      </li>
      <li>
        <button type="button" class="flex h-full w-full flex-col items-center justify-center gap-0.5" :class="ui.notifications ? 'text-ink' : 'text-faint'" @click="ui.notifications = !ui.notifications">
          <span class="relative"><Bell class="size-5" /><span v-if="notifications.unread" class="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-accent ring-2 ring-[var(--bg)]" /></span>
          {{ __('Notifications') }}
        </button>
      </li>
      <li>
        <button type="button" class="flex h-full w-full flex-col items-center justify-center gap-0.5 text-faint" @click="ui.mobileMenu = true"><Menu class="size-5" />{{ __('More') }}</button>
      </li>
    </ul>
  </nav>
</template>
