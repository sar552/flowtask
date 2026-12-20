import { defineStore } from 'pinia'
import { ref } from 'vue'
import { call } from '@/lib/api'
import { onRealtime } from '@/lib/realtime'
import type { UserCard } from '@/lib/types'
import { useTasks } from './tasks'

export interface NotificationItem {
  name: string
  subject: string
  read: 0 | 1
  document_name: string
  from_user: string
  creation: string
}

export const useNotifications = defineStore('notifications', () => {
  const items = ref<NotificationItem[]>([])
  const unread = ref(0)
  const loading = ref(false)
  const loaded = ref(false)
  const error = ref<unknown>(null)
  const hasMore = ref(false)
  const loadingMore = ref(false)
  const PAGE = 40
  type Page = { items: NotificationItem[]; has_more: boolean; users: Record<string, UserCard>; unread: number }

  /** The newest page; a live refresh re-reads as many as are already shown, so opened pages stay. */
  async function load() {
    loading.value = true
    try {
      const res = await call<Page>('account.notifications', { start: 0, limit: Math.min(Math.max(PAGE, items.value.length), 100) })
      useTasks().addUsers(res.users)
      items.value = res.items
      hasMore.value = !!res.has_more
      unread.value = res.unread
      loaded.value = true
      error.value = null
    } catch (e) {
      error.value = e
      throw e
    } finally {
      loading.value = false
    }
  }

  async function loadMore() {
    if (loadingMore.value || !hasMore.value) return
    loadingMore.value = true
    try {
      const res = await call<Page>('account.notifications', { start: items.value.length, limit: PAGE })
      useTasks().addUsers(res.users)
      const seen = new Set(items.value.map((n) => n.name))
      items.value = [...items.value, ...res.items.filter((n) => !seen.has(n.name))]
      hasMore.value = !!res.has_more
      unread.value = res.unread
    } finally {
      loadingMore.value = false
    }
  }

  async function refreshCount() {
    unread.value = await call<number>('account.unread_count').catch(() => unread.value)
  }

  async function markRead(name?: string, task?: string) {
    items.value.forEach((n) => {
      if ((!name && !task) || n.name === name || n.document_name === task) n.read = 1
    })
    const res = await call<{ unread: number }>('account.mark_read', { name, task })
    unread.value = res.unread
  }

  onRealtime('notification', () => {
    refreshCount()
    if (loaded.value) load()
  })

  return { items, unread, loading, loaded, error, hasMore, loadingMore, load, loadMore, refreshCount, markRead }
})
