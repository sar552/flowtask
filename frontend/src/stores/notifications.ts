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

  async function load() {
    loading.value = true
    try {
      const res = await call<{ items: NotificationItem[]; users: Record<string, UserCard>; unread: number }>('account.notifications', { limit: 40 })
      useTasks().addUsers(res.users)
      items.value = res.items
      unread.value = res.unread
      loaded.value = true
    } finally {
      loading.value = false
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

  return { items, unread, loading, loaded, load, refreshCount, markRead }
})
