<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { Archive, FolderKanban, Plus, Star } from '@lucide/vue'
import PageHeader from '@/components/layout/PageHeader.vue'
import ProjectDialog from '@/components/layout/ProjectDialog.vue'
import ProjectIcon from '@/components/layout/ProjectIcon.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import LoadError from '@/components/ui/LoadError.vue'
import RowSkeleton from '@/components/ui/RowSkeleton.vue'
import Btn from '@/components/ui/Btn.vue'
import Avatar from '@/components/ui/Avatar.vue'
import { __ } from '@/lib/i18n'
import { formatDay } from '@/lib/dates'
import { useProjects } from '@/stores/projects'
import { useSession } from '@/stores/session'
import { useTasks } from '@/stores/tasks'

const projects = useProjects()
const session = useSession()
const store = useTasks()
const dialog = ref(false)
const showArchived = ref(false)
const fav = computed(() => new Set(session.prefs.favorite_projects || []))

/** Archived projects are a separate list: showing them never adds them to the sidebar or pickers. */
async function toggleArchived() {
  showArchived.value = !showArchived.value
  if (showArchived.value) await projects.loadArchived()
}
const shown = computed(() => (showArchived.value ? projects.archived : projects.list))
const ready = computed(() => (showArchived.value ? projects.archivedLoaded : projects.loaded))
function retry() {
  showArchived.value ? projects.loadArchived() : projects.load()
}
onMounted(() => projects.loaded || projects.load())
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <PageHeader :title="__('Projects')">
      <template #icon><FolderKanban class="hidden size-4 shrink-0 text-faint sm:block" /></template>
      <template #actions>
        <Btn size="sm" variant="ghost" :class="showArchived && 'bg-hover text-ink'" @click="toggleArchived"><Archive class="size-3.5" /><span class="hidden sm:inline">{{ __('Archived') }}</span></Btn>
        <Btn size="sm" variant="primary" @click="dialog = true"><Plus class="size-3.5" />{{ __('New project') }}</Btn>
      </template>
    </PageHeader>
    <div class="min-h-0 flex-1 overflow-y-auto">
      <LoadError v-if="projects.error && !projects.loading" :error="projects.error" @retry="retry" />
      <RowSkeleton v-else-if="!ready" :rows="5" />
      <EmptyState v-else-if="!shown.length && showArchived" :icon="Archive" :title="__('No archived projects.')" />
      <EmptyState v-else-if="!shown.length" :icon="FolderKanban" :title="__('No projects yet.')" :text="__('Projects group related tasks, for example Website or Server Infrastructure.')">
        <Btn size="sm" variant="primary" @click="dialog = true">{{ __('Create a project') }}</Btn>
      </EmptyState>
      <table v-else class="w-full text-13">
        <thead class="sticky top-0 bg-canvas text-left text-meta text-faint">
          <tr class="border-b border-line">
            <th class="h-9 pl-4 font-medium sm:pl-6">{{ __('Name') }}</th>
            <th class="hidden w-48 font-medium md:table-cell">{{ __('Progress') }}</th>
            <th class="hidden w-28 font-medium sm:table-cell">{{ __('Open') }}</th>
            <th class="hidden w-32 font-medium lg:table-cell">{{ __('Target date') }}</th>
            <th class="hidden w-28 font-medium lg:table-cell">{{ __('Members') }}</th>
            <th class="w-10" />
          </tr>
        </thead>
        <tbody>
          <tr v-for="p in shown" :key="p.name" class="group border-b border-line hover:bg-hover/60">
            <td class="h-12 pl-4 sm:pl-6">
              <RouterLink :to="`/projects/${p.name}`" class="flex items-center gap-2.5">
                <ProjectIcon :icon="p.icon" :color="p.color" :size="16" />
                <span class="truncate text-body font-medium text-ink" :class="p.archived ? 'text-muted line-through' : ''">{{ p.project_name }}</span>
              </RouterLink>
            </td>
            <td class="hidden md:table-cell">
              <div v-if="p.progress?.total" class="flex items-center gap-2 pr-6">
                <div class="h-1.5 flex-1 overflow-hidden rounded-full bg-surface"><div class="h-full rounded-full" :style="{ width: Math.round((p.progress.done / p.progress.total) * 100) + '%', background: p.color }" /></div>
                <span class="w-9 text-right text-meta text-muted tabular">{{ Math.round((p.progress.done / p.progress.total) * 100) }}%</span>
              </div>
              <span v-else class="text-faint">—</span>
            </td>
            <td class="hidden text-muted tabular sm:table-cell">{{ p.progress?.open || 0 }}</td>
            <td class="hidden text-muted lg:table-cell">{{ p.target_date ? formatDay(p.target_date, true) : '—' }}</td>
            <td class="hidden lg:table-cell">
              <div class="flex -space-x-1.5">
                <Avatar v-for="m in p.members.slice(0, 4)" :key="m" :user="store.users[m]" :name="m" :size="20" class="ring-2 ring-[var(--bg)]" />
              </div>
            </td>
            <td class="pr-3">
              <button type="button" class="inline-flex size-7 items-center justify-center rounded-md hover:bg-surface" :class="fav.has(p.name) ? 'text-warning' : 'text-faint [@media(hover:hover)]:opacity-0 group-hover:opacity-100 focus-visible:opacity-100'" :aria-label="fav.has(p.name) ? __('Remove from favorites') : __('Add to favorites')" @click="projects.toggleFavorite(p.name)"><Star class="size-3.5" :class="fav.has(p.name) && 'fill-current'" /></button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <ProjectDialog :open="dialog" @close="dialog = false" />
  </div>
</template>
