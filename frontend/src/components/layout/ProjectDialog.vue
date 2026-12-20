<script setup lang="ts">
import { reactive, ref, watch } from 'vue'
import Dialog from '@/components/ui/Dialog.vue'
import Btn from '@/components/ui/Btn.vue'
import Avatar from '@/components/ui/Avatar.vue'
import Popover from '@/components/ui/Popover.vue'
import MenuList from '@/components/ui/MenuList.vue'
import { X } from '@lucide/vue'
import { call } from '@/lib/api'
import { __ } from '@/lib/i18n'
import { useProjects } from '@/stores/projects'
import { useTasks } from '@/stores/tasks'
import { useUI } from '@/stores/ui'
import type { Project, UserCard } from '@/lib/types'

const props = defineProps<{ open: boolean; project?: Project | null }>()
const emit = defineEmits<{ close: []; saved: [name: string] }>()
const projects = useProjects()
const store = useTasks()
const ui = useUI()
const COLORS = ['#5B5BD6', '#2563EB', '#0891B2', '#16A34A', '#CA8A04', '#EA580C', '#DC2626', '#DB2777', '#7C3AED', '#71717A']
const form = reactive({ project_name: '', color: COLORS[0], description: '', visibility: 'Team' as 'Team' | 'Members', target_date: '', members: [] as string[] })
const busy = ref(false)
const people = ref<UserCard[]>([])

watch(
  () => props.open,
  (v) => {
    if (!v) return
    const p = props.project
    Object.assign(form, {
      project_name: p?.project_name || '',
      color: p?.color || COLORS[Math.floor(Math.random() * COLORS.length)],
      description: p?.description || '',
      visibility: p?.visibility || 'Team',
      target_date: p?.target_date || '',
      members: [...(p?.members || [])],
    })
  },
  { immediate: true },
)

async function loadPeople(q = '') {
  people.value = await call<UserCard[]>('workspace.people', { q, purpose: 'assign' }).catch(() => [])
  store.addUsers(Object.fromEntries(people.value.map((u) => [u.name, u])))
}
function toggleMember(u: string) {
  form.members = form.members.includes(u) ? form.members.filter((m) => m !== u) : [...form.members, u]
}

async function submit() {
  if (!form.project_name.trim() || busy.value) return
  busy.value = true
  try {
    const doc = await projects.save({ ...form, project_name: form.project_name.trim(), target_date: form.target_date || null }, props.project?.name)
    ui.toast(props.project ? __('Project updated') : __('Project created'), 'success')
    emit('saved', doc.name)
    emit('close')
  } catch (e) {
    ui.error(e)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <Dialog :open="open" width="480px" :label="project ? __('Edit project') : __('New project')" @close="emit('close')">
    <form class="flex flex-col" @submit.prevent="submit">
      <div class="flex flex-col gap-4 p-5">
        <h2 class="text-section font-semibold">{{ project ? __('Edit project') : __('New project') }}</h2>
        <label class="flex flex-col gap-1.5">
          <span class="text-meta text-muted">{{ __('Name') }}</span>
          <input v-model="form.project_name" autofocus required maxlength="140" class="h-9 rounded-md border border-line bg-canvas px-3 text-body outline-none focus:border-accent" :placeholder="__('e.g. Website')" />
        </label>
        <div class="flex flex-col gap-1.5">
          <span class="text-meta text-muted">{{ __('Color') }}</span>
          <div class="flex flex-wrap gap-1.5" role="radiogroup" :aria-label="__('Color')">
            <button v-for="c in COLORS" :key="c" type="button" role="radio" :aria-checked="form.color === c" :aria-label="c" class="size-6 rounded-md ring-offset-2 ring-offset-[var(--bg)]" :class="form.color === c && 'ring-2 ring-[var(--text-2)]'" :style="{ background: c }" @click="form.color = c" />
          </div>
        </div>
        <label class="flex flex-col gap-1.5">
          <span class="text-meta text-muted">{{ __('Description') }}</span>
          <textarea v-model="form.description" rows="2" class="resize-none rounded-md border border-line bg-canvas px-3 py-2 text-body outline-none focus:border-accent" />
        </label>
        <div class="grid grid-cols-2 gap-3">
          <label class="flex flex-col gap-1.5">
            <span class="text-meta text-muted">{{ __('Target date') }}</span>
            <input v-model="form.target_date" type="date" class="h-9 rounded-md border border-line bg-canvas px-2 text-13 outline-none focus:border-accent" />
          </label>
          <label class="flex flex-col gap-1.5">
            <span class="text-meta text-muted">{{ __('Who can see it') }}</span>
            <select v-model="form.visibility" class="h-9 rounded-md border border-line bg-canvas px-2 text-13 outline-none focus:border-accent">
              <option value="Team">{{ __('All developers') }}</option>
              <option value="Members">{{ __('Members only') }}</option>
            </select>
          </label>
        </div>
        <div class="flex flex-col gap-1.5">
          <span class="text-meta text-muted">{{ __('Members') }}</span>
          <div class="flex flex-wrap items-center gap-1.5">
            <span v-for="m in form.members" :key="m" class="inline-flex h-7 items-center gap-1.5 rounded-md bg-surface pr-1 pl-1.5 text-13">
              <Avatar :user="store.users[m]" :name="m" :size="18" />{{ store.users[m]?.full_name || m }}
              <button type="button" class="rounded text-faint hover:text-ink" :aria-label="__('Remove')" @click="toggleMember(m)"><X class="size-3" /></button>
            </span>
            <Popover :width="260" @open="loadPeople()">
              <template #trigger><Btn size="sm" variant="ghost">+ {{ __('Add') }}</Btn></template>
              <MenuList searchable :options="people.map((u) => ({ value: u.name, label: u.full_name || u.name }))" :selected="form.members" @pick="toggleMember" @search="loadPeople" />
            </Popover>
          </div>
        </div>
      </div>
      <footer class="flex justify-end gap-2 border-t border-line px-5 py-3">
        <Btn variant="ghost" @click="emit('close')">{{ __('Cancel') }}</Btn>
        <Btn type="submit" variant="primary" :loading="busy" :disabled="!form.project_name.trim()">{{ project ? __('Save') : __('Create project') }}</Btn>
      </footer>
    </form>
  </Dialog>
</template>
