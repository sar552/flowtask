<script setup lang="ts">
import LoadError from '@/components/ui/LoadError.vue'
import { computed, nextTick, ref, watch } from 'vue'
import { BellOff, CheckCheck, Settings, X } from '@lucide/vue'
import Avatar from '@/components/ui/Avatar.vue'
import { __ } from '@/lib/i18n'
import { relative } from '@/lib/dates'
import { useOpenTask } from '@/lib/nav'
import { useNotifications, type NotificationItem } from '@/stores/notifications'
import { useTasks } from '@/stores/tasks'
import { useUI } from '@/stores/ui'
import { useRouter } from 'vue-router'
import { useShortcuts } from '@/lib/shortcuts'

const ui = useUI()
const store = useTasks()
const notifications = useNotifications()
const openTask = useOpenTask()
const router = useRouter()
const open = computed(() => ui.notifications)

watch(open, (v) => v && notifications.load().catch(() => undefined), { immediate: true })

// keyboard users land in the panel when it opens, and back on what opened it when it closes
const panel = ref<HTMLElement | null>(null)
let returnTo: HTMLElement | null = null
watch(
  open,
  (v) => {
    if (v) {
      returnTo = document.activeElement as HTMLElement | null
      nextTick(() => panel.value?.focus())
    } else if (returnTo?.isConnected) {
      returnTo.focus()
      returnTo = null
    }
  },
  { immediate: true },
)
function showMore() {
  notifications.loadMore().catch((e) => ui.error(e))
}

function pick(n: NotificationItem) {
  if (!n.read) notifications.markRead(n.name).catch(() => undefined)
  ui.notifications = false
  openTask(n.document_name)
}
useShortcuts({
  escape: () => {
    if (!ui.notifications) return false
    ui.notifications = false
  },
})
/** Notification subjects come from the server already escaped; only <b> and <i> survive. */
function subject(s: string) {
  return s.replace(/<(?!\/?(b|i|strong|em)>)[^>]*>/g, '')
}
</script>

<template>
  <Teleport to="body">
    <Transition name="fade">
      <div v-if="open" class="fixed inset-0 z-40 bg-[var(--overlay)] md:bg-transparent" @pointerdown.self="ui.notifications = false">
        <section
          ref="panel"
          role="dialog"
          :aria-label="__('Notifications')"
          class="absolute inset-x-0 bottom-0 flex max-h-[85dvh] flex-col rounded-t-xl bg-canvas shadow-[var(--pop-shadow)] md:inset-x-auto md:top-14 md:right-4 md:bottom-auto md:max-h-[min(620px,80vh)] md:w-[400px] md:rounded-lg"
          tabindex="-1"
        >
          <header class="flex h-12 shrink-0 items-center gap-1 border-b border-line pr-2 pl-4">
            <h2 class="min-w-0 flex-1 truncate text-body font-semibold">{{ __('Notifications') }}</h2>
            <button v-if="notifications.unread" type="button" class="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2 text-13 whitespace-nowrap text-muted hover:bg-hover hover:text-ink" :title="__('Mark all as read')" @click="notifications.markRead()"><CheckCheck class="size-3.5" />{{ __('Read all') }}</button>
            <button type="button" class="inline-flex size-7 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-ink" :aria-label="__('Notification settings')" :title="__('Notification settings')" @click="((ui.notifications = false), router.push('/settings#notifications'))"><Settings class="size-3.5" /></button>
            <button type="button" class="inline-flex size-7 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-ink" :aria-label="__('Close')" @click="ui.notifications = false"><X class="size-4" /></button>
          </header>
          <div class="min-h-0 flex-1 overflow-y-auto">
            <div v-if="notifications.loading && !notifications.loaded" class="space-y-2 p-4" aria-hidden="true"><div v-for="i in 4" :key="i" class="skeleton h-10" /></div>
            <LoadError v-else-if="notifications.error && !notifications.loading" compact :error="notifications.error" @retry="notifications.load().catch(() => undefined)" />
            <div v-else-if="!notifications.items.length" class="flex flex-col items-center gap-2 px-6 py-14 text-center text-13 text-muted">
              <BellOff class="size-5 text-faint" />{{ __('No notifications yet.') }}
            </div>
            <ul v-else class="py-1">
              <li v-for="n in notifications.items" :key="n.name" :data-note="n.name">
                <button type="button" class="flex w-full items-start gap-3 px-4 py-2.5 text-left hover:bg-hover" @click="pick(n)">
                  <Avatar :user="store.users[n.from_user]" :name="n.from_user" :size="24" class="mt-0.5" />
                  <span class="min-w-0 flex-1">
                    <span class="line-clamp-2 text-13 text-ink [&_b]:font-semibold" :class="n.read ? 'text-muted' : ''" v-html="subject(n.subject)" />
                    <span class="mt-0.5 block text-meta text-faint"><span class="font-mono">{{ n.document_name }}</span> · {{ relative(n.creation) }}</span>
                  </span>
                  <span v-if="!n.read" class="mt-2 size-2 shrink-0 rounded-full bg-accent" :aria-label="__('Unread')" />
                </button>
              </li>
              <li v-if="notifications.hasMore" class="px-4 py-2">
                <button type="button" class="h-8 w-full rounded-md text-meta text-muted hover:bg-hover disabled:opacity-60" :disabled="notifications.loadingMore" @click="showMore">{{ __('Show more') }}</button>
              </li>
            </ul>
          </div>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>
