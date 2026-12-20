<script setup lang="ts">
import { computed, h, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Plus, Settings, X } from '@lucide/vue'
import { TYPE_ICONS, TYPE_ICON_LABELS, typeIcon } from '@/lib/typeIcons'
import PageHeader from '@/components/layout/PageHeader.vue'
import Btn from '@/components/ui/Btn.vue'
import Avatar from '@/components/ui/Avatar.vue'
import Dialog from '@/components/ui/Dialog.vue'
import Popover from '@/components/ui/Popover.vue'
import MenuList from '@/components/ui/MenuList.vue'
import AssigneePicker from '@/components/task/AssigneePicker.vue'
import { call } from '@/lib/api'
import { __ } from '@/lib/i18n'
import { useSession } from '@/stores/session'
import { useTasks } from '@/stores/tasks'
import { useUI } from '@/stores/ui'
import type { Prefs, TaskType, UserCard } from '@/lib/types'

const route = useRoute()
const router = useRouter()
const session = useSession()
const store = useTasks()
const ui = useUI()
const sections = computed(() => [
  { key: 'preferences', label: __('Preferences') },
  { key: 'notifications', label: __('Notifications') },
  ...(session.isManager
    ? [
        { key: 'workspace', label: __('Workspace') },
        { key: 'teams', label: __('Teams') },
        { key: 'types', label: __('Task types') },
      ]
    : []),
])
const section = computed(() => {
  const key = route.hash.replace('#', '')
  return sections.value.some((s) => s.key === key) ? key : 'preferences'
})
const go = (key: string) => router.replace({ hash: '#' + key })

// ---- personal preferences
async function setLanguage(lang: Prefs['language']) {
  session.prefs.language = lang
  try {
    await call('account.save_preferences', { values: { language: lang } })
    window.location.reload()
  } catch (e) {
    ui.error(e)
  }
}
const toggles: { key: keyof Prefs; label: string; text: string }[] = [
  { key: 'notify_assignment', label: 'Assignments', text: 'A task is assigned to you or a new request arrives.' },
  { key: 'notify_status', label: 'Status changes', text: 'Status changes, completion, reopening and questions.' },
  { key: 'notify_comment', label: 'Comments and mentions', text: 'Someone comments on your task or mentions you.' },
  { key: 'notify_due', label: 'Due dates', text: 'A task is due soon or overdue.' },
]

// ---- workspace (managers)
const settings = reactive<Record<string, any>>({})
const teams = ref<any[]>([])
const types = ref<TaskType[]>([])
const savingSettings = ref(false)
async function loadManager() {
  if (!session.isManager) return
  const [s, t, ty] = await Promise.all([call('workspace.get_settings'), call<any[]>('workspace.list_teams'), call<TaskType[]>('workspace.task_types')])
  Object.assign(settings, s)
  teams.value = t
  types.value = ty
  const people = await call<UserCard[]>('workspace.people', { purpose: 'assign', limit: 50 }).catch(() => [])
  store.addUsers(Object.fromEntries(people.map((u) => [u.name, u])))
}
watch(section, (s) => ['workspace', 'teams', 'types'].includes(s) && !types.value.length && loadManager().catch(ui.error), { immediate: true })

async function saveSettings() {
  savingSettings.value = true
  try {
    const res = await call('workspace.save_settings', { values: settings })
    Object.assign(settings, res)
    session.settings.workspace_name = res.workspace_name
    session.settings.requester_can_cancel = res.requester_can_cancel
    ui.toast(__('Settings saved'), 'success')
  } catch (e) {
    ui.error(e)
  } finally {
    savingSettings.value = false
  }
}

// teams
const teamForm = reactive<{ open: boolean; name: string | null; modified: string | null; team_name: string; lead: string | null; default_assignee: string | null; description: string; members: string[]; disabled: 0 | 1 }>({ open: false, name: null, modified: null, team_name: '', lead: null, default_assignee: null, description: '', members: [], disabled: 0 })
function editTeam(t?: any) {
  Object.assign(teamForm, { open: true, name: t?.name || null, modified: t?.modified || null, team_name: t?.team_name || '', lead: t?.lead || null, default_assignee: t?.default_assignee || null, description: t?.description || '', members: [...(t?.members || [])], disabled: t?.disabled || 0 })
}
async function saveTeam() {
  try {
    const { open, name, modified, ...values } = teamForm
    // the version this form started from: someone else's newer save is not overwritten
    await call('workspace.save_team', { values, name, modified: modified || undefined })
    teamForm.open = false
    teams.value = await call('workspace.list_teams')
    ui.toast(__('Team saved'), 'success')
  } catch (e) {
    ui.error(e)
  }
}

// task types
const ICONS = TYPE_ICONS
const typeForm = reactive({ open: false, name: null as string | null, type_name: '', icon: 'clipboard', color: '#71717A', requester_can_select: 1 as 0 | 1, disabled: 0 as 0 | 1, sort_order: 50 })
function editType(t?: TaskType) {
  Object.assign(typeForm, { open: true, name: t?.name || null, type_name: t?.type_name || '', icon: t?.icon || 'clipboard', color: t?.color || '#71717A', requester_can_select: t ? t.requester_can_select : 1, disabled: t?.disabled || 0, sort_order: t?.sort_order ?? 50 })
}
async function saveType() {
  try {
    const { open, name, ...values } = typeForm
    await call('workspace.save_task_type', { values, name })
    typeForm.open = false
    types.value = await call('workspace.task_types')
    await session.reloadTypes()
    ui.toast(__('Task type saved'), 'success')
  } catch (e) {
    ui.error(e)
  }
}
const memberOptions = ref<UserCard[]>([])
async function loadMembers(q = '') {
  memberOptions.value = await call<UserCard[]>('workspace.people', { q, purpose: 'assign', limit: 30 }).catch(() => [])
  store.addUsers(Object.fromEntries(memberOptions.value.map((u) => [u.name, u])))
}
const iconOf = (name: string) => () => h(typeIcon(name), { size: 15 })
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <PageHeader :title="__('Settings')">
      <template #icon><Settings class="hidden size-4 shrink-0 text-faint sm:block" /></template>
    </PageHeader>
    <div class="min-h-0 flex-1 overflow-y-auto">
      <div class="mx-auto flex max-w-[960px] flex-col gap-6 px-3 py-5 sm:flex-row sm:px-6 sm:py-8">
        <nav class="flex shrink-0 gap-1 overflow-x-auto sm:w-44 sm:flex-col" :aria-label="__('Settings sections')">
          <button v-for="s in sections" :key="s.key" type="button" class="h-8 shrink-0 rounded-md px-2.5 text-left text-13" :class="section === s.key ? 'bg-hover font-medium text-ink' : 'text-muted hover:bg-hover hover:text-ink'" @click="go(s.key)">{{ s.label }}</button>
        </nav>

        <div class="min-w-0 flex-1">
          <!-- preferences -->
          <section v-if="section === 'preferences'" class="flex flex-col gap-6">
            <div class="flex items-center gap-3">
              <Avatar :user="session.user" :size="40" />
              <div><p class="text-body font-semibold">{{ session.user.full_name }}</p><p class="text-13 text-muted">{{ session.user.email }}</p></div>
            </div>
            <div class="flex flex-col gap-2">
              <h2 class="text-13 font-medium">{{ __('Theme') }}</h2>
              <div class="flex w-fit rounded-md bg-surface p-0.5" role="radiogroup" :aria-label="__('Theme')">
                <button v-for="t in (['System', 'Light', 'Dark'] as const)" :key="t" type="button" role="radio" :aria-checked="session.prefs.theme === t" class="h-8 rounded px-3 text-13" :class="session.prefs.theme === t ? 'bg-canvas font-medium text-ink shadow-sm' : 'text-muted'" @click="session.setPref('theme', t)">{{ { System: __('System'), Light: __('Light'), Dark: __('Dark') }[t] }}</button>
              </div>
            </div>
            <div class="flex flex-col gap-2">
              <h2 class="text-13 font-medium">{{ __('Language') }}</h2>
              <select :value="session.prefs.language" class="h-9 w-56 rounded-md border border-line bg-canvas px-2 text-13" :aria-label="__('Language')" @change="setLanguage(($event.target as HTMLSelectElement).value as Prefs['language'])">
                <option value="">{{ __('Same as my account') }}</option>
                <option value="uz">O'zbekcha</option>
                <option value="ru">Русский</option>
                <option value="en">English</option>
              </select>
            </div>
          </section>

          <!-- notifications -->
          <section v-else-if="section === 'notifications'" class="flex flex-col gap-1">
            <p class="mb-3 text-13 text-muted">{{ __('Choose what FlowTask tells you about. You never get notified about your own actions.') }}</p>
            <label v-for="t in toggles" :key="t.key" class="flex cursor-pointer items-start justify-between gap-4 border-b border-line py-3">
              <span><span class="block text-13 font-medium">{{ __(t.label) }}</span><span class="block text-13 text-muted">{{ __(t.text) }}</span></span>
              <input type="checkbox" class="mt-1 size-4 accent-[var(--accent)]" :checked="!!session.prefs[t.key]" @change="session.setPref(t.key, (($event.target as HTMLInputElement).checked ? 1 : 0) as any)" />
            </label>
            <label class="flex cursor-pointer items-start justify-between gap-4 py-3">
              <span><span class="block text-13 font-medium">{{ __('Also send by email') }}</span><span class="block text-13 text-muted">{{ session.settings.send_email_notifications ? __('A copy of each notification goes to your email address.') : __('Email notifications are turned off for this workspace.') }}</span></span>
              <input type="checkbox" class="mt-1 size-4 accent-[var(--accent)]" :disabled="!session.settings.send_email_notifications" :checked="!!session.prefs.email_notifications" @change="session.setPref('email_notifications', ($event.target as HTMLInputElement).checked ? 1 : 0)" />
            </label>
          </section>

          <!-- workspace -->
          <form v-else-if="section === 'workspace'" class="flex max-w-lg flex-col gap-4" @submit.prevent="saveSettings">
            <label class="flex flex-col gap-1.5"><span class="text-13 font-medium">{{ __('Workspace name') }}</span><input v-model="settings.workspace_name" class="h-9 rounded-md border border-line bg-canvas px-3 text-13" /></label>
            <label class="flex flex-col gap-1.5"><span class="text-13 font-medium">{{ __('Default language') }}</span>
              <select v-model="settings.default_language" class="h-9 rounded-md border border-line bg-canvas px-2 text-13"><option value="uz">O'zbekcha</option><option value="ru">Русский</option><option value="en">English</option></select>
            </label>
            <div class="flex flex-col gap-1.5">
              <span class="text-13 font-medium">{{ __('Who receives new requests') }}</span>
              <div class="flex flex-wrap items-center gap-2">
                <select v-model="settings.default_team" class="h-9 rounded-md border border-line bg-canvas px-2 text-13" :aria-label="__('Team')"><option :value="null">{{ __('No team') }}</option><option v-for="t in teams" :key="t.name" :value="t.name">{{ t.team_name }}</option></select>
                <AssigneePicker :user="settings.default_assignee" show-label @change="(u) => (settings.default_assignee = u)" />
              </div>
              <span class="text-meta text-muted">{{ __('Without a person here, every developer and manager is notified.') }}</span>
            </div>
            <label class="flex flex-col gap-1.5"><span class="text-13 font-medium">{{ __('Remind before the due date (days)') }}</span><input v-model.number="settings.due_soon_days" type="number" min="0" max="14" class="h-9 w-24 rounded-md border border-line bg-canvas px-3 text-13" /></label>
            <label class="flex items-center gap-2 text-13"><input v-model="settings.send_email_notifications" type="checkbox" :true-value="1" :false-value="0" class="accent-[var(--accent)]" />{{ __('Allow email notifications') }}</label>
            <label class="flex items-center gap-2 text-13"><input v-model="settings.requester_can_cancel" type="checkbox" :true-value="1" :false-value="0" class="accent-[var(--accent)]" />{{ __('Employees can withdraw their unprocessed requests') }}</label>
            <div><Btn type="submit" variant="primary" :loading="savingSettings">{{ __('Save') }}</Btn></div>
          </form>

          <!-- teams -->
          <section v-else-if="section === 'teams'" class="flex flex-col">
            <div class="mb-3 flex items-center justify-between"><p class="text-13 text-muted">{{ __('Teams decide which developers see which requests.') }}</p><Btn size="sm" @click="editTeam()"><Plus class="size-3.5" />{{ __('New team') }}</Btn></div>
            <p v-if="!teams.length" class="py-8 text-center text-13 text-muted">{{ __('No teams yet. Without teams every developer sees every request.') }}</p>
            <button v-for="t in teams" :key="t.name" type="button" class="flex items-center gap-3 border-b border-line py-3 text-left hover:bg-hover/60" @click="editTeam(t)">
              <span class="min-w-0 flex-1"><span class="block text-13 font-medium" :class="t.disabled ? 'text-muted line-through' : ''">{{ t.team_name }}</span><span class="block truncate text-meta text-muted">{{ t.description }}</span></span>
              <span class="flex -space-x-1.5"><Avatar v-for="m in t.members.slice(0, 5)" :key="m" :user="store.users[m]" :name="m" :size="20" class="ring-2 ring-[var(--bg)]" /></span>
            </button>
          </section>

          <!-- task types -->
          <section v-else-if="section === 'types'" class="flex flex-col">
            <div class="mb-3 flex items-center justify-between"><p class="text-13 text-muted">{{ __('The kinds of work people can submit.') }}</p><Btn size="sm" @click="editType()"><Plus class="size-3.5" />{{ __('New type') }}</Btn></div>
            <button v-for="t in types" :key="t.name" type="button" class="flex items-center gap-3 border-b border-line py-2.5 text-left hover:bg-hover/60" @click="editType(t)">
              <component :is="typeIcon(t.icon)" class="size-4" :style="{ color: t.color }" />
              <span class="flex-1 text-13" :class="t.disabled ? 'text-muted line-through' : ''">{{ __(t.type_name) }}</span>
              <span v-if="t.is_personal" class="text-meta text-faint">{{ __('Personal') }}</span>
              <span v-else-if="!t.requester_can_select" class="text-meta text-faint">{{ __('Developers only') }}</span>
            </button>
          </section>
        </div>
      </div>
    </div>

    <Dialog :open="teamForm.open" width="460px" :label="__('Team')" @close="teamForm.open = false">
      <form class="flex flex-col" @submit.prevent="saveTeam">
        <div class="flex flex-col gap-4 p-5">
          <h2 class="text-section font-semibold">{{ teamForm.name ? __('Edit team') : __('New team') }}</h2>
          <label class="flex flex-col gap-1.5"><span class="text-meta text-muted">{{ __('Name') }}</span><input v-model="teamForm.team_name" autofocus required class="h-9 rounded-md border border-line bg-canvas px-3 text-13" /></label>
          <label class="flex flex-col gap-1.5"><span class="text-meta text-muted">{{ __('Description') }}</span><input v-model="teamForm.description" class="h-9 rounded-md border border-line bg-canvas px-3 text-13" /></label>
          <div class="grid grid-cols-2 gap-3">
            <div class="flex flex-col gap-1.5"><span class="text-meta text-muted">{{ __('Lead') }}</span><AssigneePicker :user="teamForm.lead" show-label @change="(u) => (teamForm.lead = u)" /></div>
            <div class="flex flex-col gap-1.5"><span class="text-meta text-muted">{{ __('Receives new requests') }}</span><AssigneePicker :user="teamForm.default_assignee" show-label @change="(u) => (teamForm.default_assignee = u)" /></div>
          </div>
          <div class="flex flex-col gap-1.5">
            <span class="text-meta text-muted">{{ __('Members') }}</span>
            <div class="flex flex-wrap items-center gap-1.5">
              <span v-for="m in teamForm.members" :key="m" class="inline-flex h-7 items-center gap-1.5 rounded-md bg-surface pr-1 pl-1.5 text-13"><Avatar :user="store.users[m]" :name="m" :size="18" />{{ store.users[m]?.full_name || m }}<button type="button" class="text-faint hover:text-ink" :aria-label="__('Remove')" @click="teamForm.members = teamForm.members.filter((x) => x !== m)"><X class="size-3" /></button></span>
              <Popover :width="260" @open="loadMembers()">
                <template #trigger><Btn size="sm" variant="ghost">+ {{ __('Add') }}</Btn></template>
                <MenuList searchable :options="memberOptions.map((u) => ({ value: u.name, label: u.full_name }))" :selected="teamForm.members" @pick="(u) => (teamForm.members = teamForm.members.includes(u) ? teamForm.members.filter((x) => x !== u) : [...teamForm.members, u])" @search="loadMembers" />
              </Popover>
            </div>
          </div>
          <label v-if="teamForm.name" class="flex items-center gap-2 text-13"><input v-model="teamForm.disabled" type="checkbox" :true-value="1" :false-value="0" class="accent-[var(--accent)]" />{{ __('Disabled') }}</label>
        </div>
        <footer class="flex justify-end gap-2 border-t border-line px-5 py-3"><Btn variant="ghost" @click="teamForm.open = false">{{ __('Cancel') }}</Btn><Btn type="submit" variant="primary" :disabled="!teamForm.team_name.trim()">{{ __('Save') }}</Btn></footer>
      </form>
    </Dialog>

    <Dialog :open="typeForm.open" width="420px" :label="__('Task type')" @close="typeForm.open = false">
      <form class="flex flex-col" @submit.prevent="saveType">
        <div class="flex flex-col gap-4 p-5">
          <h2 class="text-section font-semibold">{{ typeForm.name ? __('Edit task type') : __('New task type') }}</h2>
          <label class="flex flex-col gap-1.5"><span class="text-meta text-muted">{{ __('Name') }}</span><input v-model="typeForm.type_name" autofocus required :disabled="!!typeForm.name" class="h-9 rounded-md border border-line bg-canvas px-3 text-13 disabled:text-muted" /></label>
          <div class="flex flex-col gap-1.5">
            <span class="text-meta text-muted">{{ __('Icon') }}</span>
            <div class="flex flex-wrap gap-1">
              <button v-for="(comp, key) in ICONS" :key="key" type="button" class="inline-flex size-8 items-center justify-center rounded-md border" :class="typeForm.icon === key ? 'border-accent bg-accent-soft' : 'border-line hover:bg-hover'" :aria-label="__(TYPE_ICON_LABELS[key] || String(key))" :title="__(TYPE_ICON_LABELS[key] || String(key))" :aria-pressed="typeForm.icon === key" @click="typeForm.icon = String(key)"><component :is="iconOf(String(key))" :style="{ color: typeForm.color }" /></button>
            </div>
          </div>
          <label class="flex items-center gap-3 text-13"><span class="text-meta text-muted">{{ __('Color') }}</span><input v-model="typeForm.color" type="color" class="h-8 w-12 rounded border border-line bg-canvas" /></label>
          <label class="flex items-center gap-2 text-13"><input v-model="typeForm.requester_can_select" type="checkbox" :true-value="1" :false-value="0" class="accent-[var(--accent)]" />{{ __('Employees can choose it') }}</label>
          <label v-if="typeForm.name" class="flex items-center gap-2 text-13"><input v-model="typeForm.disabled" type="checkbox" :true-value="1" :false-value="0" class="accent-[var(--accent)]" />{{ __('Disabled') }}</label>
        </div>
        <footer class="flex justify-end gap-2 border-t border-line px-5 py-3"><Btn variant="ghost" @click="typeForm.open = false">{{ __('Cancel') }}</Btn><Btn type="submit" variant="primary" :disabled="!typeForm.type_name.trim()">{{ __('Save') }}</Btn></footer>
      </form>
    </Dialog>
  </div>
</template>
