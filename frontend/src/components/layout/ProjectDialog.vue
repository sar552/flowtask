<script setup lang="ts">
import { reactive, ref, watch } from 'vue'
import Dialog from '@/components/ui/Dialog.vue'
import Btn from '@/components/ui/Btn.vue'
import Avatar from '@/components/ui/Avatar.vue'
import Popover from '@/components/ui/Popover.vue'
import MenuList from '@/components/ui/MenuList.vue'
import { ChevronDown, X } from '@lucide/vue'
import ProjectIcon from './ProjectIcon.vue'
import { call } from '@/lib/api'
import { __ } from '@/lib/i18n'
import { useProjects } from '@/stores/projects'
import { useTasks } from '@/stores/tasks'
import { useUI } from '@/stores/ui'
import { useSession } from '@/stores/session'
import { PROJECT_ICONS, PROJECT_ICON_LABELS } from '@/lib/projectIcons'
import type { Project, UserCard } from '@/lib/types'

const props = defineProps<{ open: boolean; project?: Project | null }>()
const emit = defineEmits<{ close: []; saved: [name: string] }>()
const projects = useProjects()
const store = useTasks()
const ui = useUI()
const session = useSession()
const ICON_KEYS = Object.keys(PROJECT_ICONS)
const COLORS = ['#5B5BD6', '#2563EB', '#0891B2', '#16A34A', '#CA8A04', '#EA580C', '#DC2626', '#DB2777', '#7C3AED', '#71717A']
/** Spoken names of the colours above, in the same order. */
const COLOR_NAMES = ['Indigo', 'Blue', 'Cyan', 'Green', 'Yellow', 'Orange', 'Red', 'Pink', 'Purple', 'Gray']
const form = reactive({ project_name: '', icon: 'folder', color: COLORS[0], description: '', visibility: 'Team' as 'Team' | 'Members', start_date: '', target_date: '', project_owner: '', team: '', members: [] as string[] })
const busy = ref(false)
const people = ref<UserCard[]>([])
const teams = ref<{ name: string; team_name: string; disabled?: 0 | 1 }[]>([])
/** What the dialog opened with, to tell whether anything was typed or changed. */
let initial = ''
const snapshot = () => JSON.stringify(form)

watch(
  () => props.open,
  (v) => {
    if (!v) return
    const p = props.project
    Object.assign(form, {
      project_name: p?.project_name || '',
      icon: p?.icon && PROJECT_ICONS[p.icon] ? p.icon : 'folder',
      color: p?.color || COLORS[Math.floor(Math.random() * COLORS.length)],
      description: p?.description || '',
      visibility: p?.visibility || 'Team',
      start_date: p?.start_date || '',
      target_date: p?.target_date || '',
      project_owner: p ? p.project_owner || '' : session.user.name,
      team: p?.team || '',
      members: [...(p?.members || [])],
    })
    store.addUsers({ [session.user.name]: { name: session.user.name, full_name: session.user.full_name, image: session.user.image } })
    initial = snapshot()
    loadTeams()
  },
  { immediate: true },
)
async function tryClose() {
  if (snapshot() !== initial) {
    const ok = await ui.ask({ title: __('Discard changes?'), text: __('The project has unsaved changes.'), confirmLabel: __('Discard'), danger: true })
    if (ok === null) return
  }
  emit('close')
}

async function loadPeople(q = '') {
  people.value = await call<UserCard[]>('workspace.people', { q, purpose: 'assign' }).catch(() => [])
  store.addUsers(Object.fromEntries(people.value.map((u) => [u.name, u])))
}
async function loadTeams() {
  const all = await call<{ name: string; team_name: string; disabled?: 0 | 1 }[]>('workspace.list_teams').catch(() => [])
  // a disabled team stays listed only while the project still belongs to it
  teams.value = (all || []).filter((t) => !t.disabled || t.name === form.team)
}
function ownerName(u: string) {
  return store.users[u]?.full_name || u
}
function toggleMember(u: string) {
  form.members = form.members.includes(u) ? form.members.filter((m) => m !== u) : [...form.members, u]
}

async function submit() {
  if (!form.project_name.trim() || busy.value) return
  busy.value = true
  try {
    const values = { ...form, project_name: form.project_name.trim(), start_date: form.start_date || null, target_date: form.target_date || null, team: form.team || null, project_owner: form.project_owner || null }
    const doc = await projects.save(values, props.project?.name, props.project?.modified)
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
  <Dialog :open="open" width="520px" :label="project ? __('Edit project') : __('New project')" @close="tryClose">
    <form class="flex flex-col" @submit.prevent="submit">
      <div class="flex flex-col gap-4 p-5">
        <h2 class="text-section font-semibold">{{ project ? __('Edit project') : __('New project') }}</h2>
        <label class="flex flex-col gap-1.5">
          <span class="text-meta text-muted">{{ __('Name') }}</span>
          <input v-model="form.project_name" autofocus required maxlength="140" class="h-9 rounded-md border border-line bg-canvas px-3 text-body outline-none focus:border-accent" :placeholder="__('e.g. Website')" />
        </label>
        <div class="flex flex-col gap-1.5">
          <span class="text-meta text-muted">{{ __('Icon') }}</span>
          <div class="flex flex-wrap gap-1" role="radiogroup" :aria-label="__('Icon')">
            <button
              v-for="k in ICON_KEYS"
              :key="k"
              type="button"
              role="radio"
              :aria-checked="form.icon === k"
              :aria-label="__(PROJECT_ICON_LABELS[k])"
              :title="__(PROJECT_ICON_LABELS[k])"
              class="inline-flex size-8 items-center justify-center rounded-md border"
              :class="form.icon === k ? 'border-accent bg-accent-soft' : 'border-transparent hover:bg-hover'"
              @click="form.icon = k"
            >
              <ProjectIcon :icon="k" :color="form.color" :size="16" />
            </button>
          </div>
        </div>
        <div class="flex flex-col gap-1.5">
          <span class="text-meta text-muted">{{ __('Color') }}</span>
          <div class="flex flex-wrap gap-1.5" role="radiogroup" :aria-label="__('Color')">
            <button v-for="(c, i) in COLORS" :key="c" type="button" role="radio" :aria-checked="form.color === c" :aria-label="__(COLOR_NAMES[i])" :title="__(COLOR_NAMES[i])" class="size-6 rounded-md ring-offset-2 ring-offset-[var(--bg)]" :class="form.color === c && 'ring-2 ring-[var(--text-2)]'" :style="{ background: c }" @click="form.color = c" />
          </div>
        </div>
        <label class="flex flex-col gap-1.5">
          <span class="text-meta text-muted">{{ __('Description') }}</span>
          <textarea v-model="form.description" rows="2" class="resize-none rounded-md border border-line bg-canvas px-3 py-2 text-body outline-none focus:border-accent" />
        </label>
        <div class="grid grid-cols-2 gap-3">
          <label class="flex flex-col gap-1.5">
            <span class="text-meta text-muted">{{ __('Start date') }}</span>
            <input v-model="form.start_date" type="date" :max="form.target_date || undefined" class="h-9 rounded-md border border-line bg-canvas px-2 text-13 outline-none focus:border-accent" />
          </label>
          <label class="flex flex-col gap-1.5">
            <span class="text-meta text-muted">{{ __('Target date') }}</span>
            <input v-model="form.target_date" type="date" :min="form.start_date || undefined" class="h-9 rounded-md border border-line bg-canvas px-2 text-13 outline-none focus:border-accent" />
          </label>
          <div class="flex flex-col gap-1.5">
            <span class="text-meta text-muted">{{ __('Owner') }}</span>
            <Popover :width="260" @open="loadPeople()">
              <template #trigger>
                <button type="button" class="flex h-9 w-full items-center gap-2 rounded-md border border-line bg-canvas px-2 text-left text-13" :aria-label="__('Owner') + ': ' + ownerName(form.project_owner)">
                  <Avatar :user="store.users[form.project_owner]" :name="form.project_owner" :size="18" />
                  <span class="min-w-0 flex-1 truncate">{{ ownerName(form.project_owner) }}</span>
                  <ChevronDown class="size-3.5 text-faint" aria-hidden="true" />
                </button>
              </template>
              <MenuList searchable :options="people.map((u) => ({ value: u.name, label: u.full_name || u.name }))" :selected="form.project_owner" @pick="(u) => (form.project_owner = u)" @search="loadPeople" />
            </Popover>
          </div>
          <label class="flex flex-col gap-1.5">
            <span class="text-meta text-muted">{{ __('Team') }}</span>
            <select v-model="form.team" class="h-9 rounded-md border border-line bg-canvas px-2 text-13 outline-none focus:border-accent">
              <option value="">{{ __('No team') }}</option>
              <option v-for="tm in teams" :key="tm.name" :value="tm.name">{{ tm.team_name }}</option>
            </select>
          </label>
          <label class="col-span-2 flex flex-col gap-1.5">
            <span class="text-meta text-muted">{{ __('Who can see it') }}</span>
            <select v-model="form.visibility" class="h-9 rounded-md border border-line bg-canvas px-2 text-13 outline-none focus:border-accent">
              <option value="Team">{{ form.team ? __('Everyone in the team') : __('All developers') }}</option>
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
        <Btn variant="ghost" @click="tryClose">{{ __('Cancel') }}</Btn>
        <Btn type="submit" variant="primary" :loading="busy" :disabled="!form.project_name.trim()">{{ project ? __('Save') : __('Create project') }}</Btn>
      </footer>
    </form>
  </Dialog>
</template>
