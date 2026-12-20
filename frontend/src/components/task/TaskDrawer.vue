<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import TaskDetail from './TaskDetail.vue'
import { useShortcuts } from '@/lib/shortcuts'

const route = useRoute()
const router = useRouter()
const name = computed(() => (typeof route.query.task === 'string' ? route.query.task : null))
const detail = ref<InstanceType<typeof TaskDetail> | null>(null)

function close() {
  const query = { ...route.query }
  delete query.task
  router.push({ query })
}
useShortcuts({
  escape: (e) => {
    if (!name.value || document.querySelector('[role=dialog]')) return false
    if ((e.target as HTMLElement).closest?.('textarea,input')) return false
    detail.value?.close()
  },
})
</script>

<template>
  <Transition name="drawer">
    <aside
      v-if="name"
      class="fixed inset-0 z-30 flex flex-col bg-canvas md:inset-y-0 md:right-0 md:left-auto md:w-[min(680px,58vw)] md:min-w-[560px] md:border-l md:border-line md:shadow-[-16px_0_40px_-24px_rgb(0_0_0/0.25)]"
      :aria-label="name"
      tabindex="-1"
    >
      <TaskDetail ref="detail" :key="name" :name="name" mode="drawer" @close="close" />
    </aside>
  </Transition>
</template>
