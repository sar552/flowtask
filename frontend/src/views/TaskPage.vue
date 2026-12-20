<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import TaskDetail from '@/components/task/TaskDetail.vue'

/** /flowtask/task/FT-00001: the same detail as the drawer, as a full page. */
const route = useRoute()
const router = useRouter()
const name = computed(() => String(route.params.name || '').toUpperCase())
function close() {
  if (window.history.state?.back) router.back()
  else router.push('/')
}
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <TaskDetail :key="name" :name="name" mode="page" @close="close" />
  </div>
</template>
