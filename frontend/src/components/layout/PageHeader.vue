<script setup lang="ts">
import { ArrowLeft, Bell, LogOut, Menu, Search, Settings } from '@lucide/vue'
import { useRouter } from 'vue-router'
import TimerChip from './TimerChip.vue'
import Avatar from '@/components/ui/Avatar.vue'
import Kbd from '@/components/ui/Kbd.vue'
import MenuList from '@/components/ui/MenuList.vue'
import Popover from '@/components/ui/Popover.vue'
import { logout } from '@/lib/api'
import { __ } from '@/lib/i18n'
import { modKey } from '@/lib/shortcuts'
import { useNotifications } from '@/stores/notifications'
import { useSession } from '@/stores/session'
import { useUI } from '@/stores/ui'

defineProps<{ title: string; crumbs?: { label: string; to?: string }[] }>()
const notifications = useNotifications()
const session = useSession()
const ui = useUI()
const router = useRouter()
const accountMenu = [
  // Desk users (the main Frappe/ERPNext system) get a way back; others would only be refused there
  ...(session.user.desk ? [{ value: 'desk', label: __('Back to the main system'), icon: ArrowLeft }] : []),
  { value: 'settings', label: __('Settings'), icon: Settings },
  { value: 'logout', label: __('Log out'), icon: LogOut },
]
function onAccount(v: string) {
  if (v === 'desk') window.location.href = '/desk'
  else if (v === 'settings') router.push('/settings')
  else logout()
}
</script>

<template>
  <header class="flex h-14 shrink-0 items-center gap-2 border-b border-line px-3 sm:px-4">
    <button type="button" class="-ml-1 inline-flex size-8 items-center justify-center rounded-md text-muted hover:bg-hover md:hidden" :aria-label="__('Open menu')" @click="ui.mobileMenu = true"><Menu class="size-4" /></button>
    <div class="flex min-w-0 flex-1 items-center gap-1.5">
      <template v-for="c in crumbs || []" :key="c.label">
        <RouterLink v-if="c.to" :to="c.to" class="hidden truncate text-body text-muted hover:text-ink sm:inline">{{ c.label }}</RouterLink>
        <span v-else class="hidden truncate text-body text-muted sm:inline">{{ c.label }}</span>
        <span class="hidden text-faint sm:inline" aria-hidden="true">/</span>
      </template>
      <slot name="icon" />
      <h1 class="truncate text-section font-semibold tracking-[-0.01em] sm:text-title">{{ title }}</h1>
      <slot name="after-title" />
    </div>
    <div class="flex shrink-0 items-center gap-1">
      <slot name="actions" />
      <TimerChip />
      <button type="button" class="hidden h-8 items-center gap-2 rounded-md border border-line px-2.5 text-13 text-faint hover:border-line-strong hover:text-muted lg:inline-flex" @click="ui.palette = true">
        <Search class="size-3.5" />{{ __('Search') }}<Kbd>{{ modKey }} K</Kbd>
      </button>
      <button type="button" class="inline-flex size-8 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-ink lg:hidden" :aria-label="__('Search')" @click="ui.palette = true"><Search class="size-4" /></button>
      <button type="button" class="relative hidden size-8 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-ink md:inline-flex" :aria-label="notifications.unread ? __('Notifications ({0} unread)', notifications.unread) : __('Notifications')" @click="ui.notifications = !ui.notifications">
        <Bell class="size-4" />
        <span v-if="notifications.unread" class="absolute top-1.5 right-1.5 size-2 rounded-full bg-accent ring-2 ring-[var(--bg)]" />
      </button>
      <Popover :width="220" placement="bottom-end" popup="menu">
        <template #trigger>
          <button type="button" class="hidden size-8 items-center justify-center rounded-full hover:bg-hover sm:inline-flex" :aria-label="__('Account: {0}', session.user.full_name || session.user.name)" :title="session.user.full_name || session.user.name">
            <Avatar :user="session.user" :size="24" />
          </button>
        </template>
        <template #default="{ close }">
          <div class="border-b border-line px-3 py-2">
            <p class="truncate text-13 font-medium text-ink">{{ session.user.full_name || session.user.name }}</p>
            <p class="truncate text-meta text-muted">{{ session.user.email || session.user.name }}</p>
          </div>
          <MenuList :options="accountMenu" @pick="(v) => (close(), onAccount(v))" />
        </template>
      </Popover>
    </div>
  </header>
</template>
