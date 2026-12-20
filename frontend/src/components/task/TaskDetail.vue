<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { Archive, ArchiveRestore, Check, ChevronRight, Copy, Ellipsis, HelpCircle, Lock, Maximize2, Plus, RotateCcw, X } from '@lucide/vue'
import Btn from '@/components/ui/Btn.vue'
import IconBtn from '@/components/ui/IconBtn.vue'
import Avatar from '@/components/ui/Avatar.vue'
import Popover from '@/components/ui/Popover.vue'
import MenuList from '@/components/ui/MenuList.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import StatusPicker from './StatusPicker.vue'
import StatusIcon from './StatusIcon.vue'
import PriorityPicker from './PriorityPicker.vue'
import AssigneePicker from './AssigneePicker.vue'
import DuePicker from './DuePicker.vue'
import ProjectPicker from './ProjectPicker.vue'
import TypePicker from './TypePicker.vue'
import Attachments from './Attachments.vue'
import Checklist from './Checklist.vue'
import Subtasks from './Subtasks.vue'
import Timeline from './Timeline.vue'
import Composer from './Composer.vue'
import TimeTracker from './TimeTracker.vue'
import { useTasks } from '@/stores/tasks'
import { useSession } from '@/stores/session'
import { useUI } from '@/stores/ui'
import { useNotifications } from '@/stores/notifications'
import { call } from '@/lib/api'
import { __ } from '@/lib/i18n'
import { URGENCIES } from '@/lib/meta'
import { formatDateTime, relative } from '@/lib/dates'
import { renderRich } from '@/lib/text'
import { useOpenTask } from '@/lib/nav'
import type { ChecklistItem, FileInfo, Status, Task } from '@/lib/types'

const props = defineProps<{ name: string; mode: 'drawer' | 'page' }>()
const emit = defineEmits<{ close: [] }>()
const store = useTasks()
const session = useSession()
const ui = useUI()
const notifications = useNotifications()
const router = useRouter()
const openTask = useOpenTask()
const state = ref<'loading' | 'ready' | 'missing'>('loading')
const busyAction = ref<string | null>(null)
const t = computed<Task | undefined>(() => store.byName[props.name])
const staff = session.isStaff
const me = session.user.name

const titleDraft = ref('')
const descEditing = ref(false)
const descDraft = ref('')
const tagDraft = ref('')
const composer = ref<InstanceType<typeof Composer> | null>(null)
const timeline = ref<InstanceType<typeof Timeline> | null>(null)
const attachments = ref<InstanceType<typeof Attachments> | null>(null)

async function load() {
  state.value = store.byName[props.name]?.can ? 'ready' : 'loading'
  try {
    const task = await store.fetchTask(props.name, true)
    state.value = task ? 'ready' : 'missing'
    if (task) {
      titleDraft.value = task.title
      if (notifications.unread) notifications.markRead(undefined, props.name).catch(() => undefined)
    }
  } catch (e) {
    ui.error(e)
    state.value = store.byName[props.name] ? 'ready' : 'missing'
  }
}
watch(() => props.name, load, { immediate: true })
watch(() => t.value?.title, (v) => v !== undefined && (titleDraft.value = v))

const can = computed(() => t.value?.can)
const files = computed(() => (Array.isArray(t.value?.attachments) ? (t.value!.attachments as FileInfo[]) : []))
const checklist = computed(() => (Array.isArray(t.value?.checklist) && typeof (t.value!.checklist as any)[0] !== 'number' ? (t.value!.checklist as ChecklistItem[]) : []))
const subtasks = computed(() => (Array.isArray(t.value?.subtasks) && typeof (t.value!.subtasks as any)[0] !== 'number' ? (t.value!.subtasks as Task[]) : []))
const isRequester = computed(() => !!t.value && (t.value.requested_by === me || t.value.owner === me))
const dirty = computed(() => descEditing.value && descDraft.value !== (t.value?.description || ''))

async function set(values: Record<string, any>) {
  await store.update(props.name, values).catch(() => undefined)
}
async function saveTitle() {
  const v = titleDraft.value.trim()
  if (!t.value) return
  if (!v) return (titleDraft.value = t.value.title)
  if (v !== t.value.title) await set({ title: v })
}
function editDescription() {
  if (!can.value?.edit) return
  descDraft.value = t.value?.description || ''
  descEditing.value = true
  nextTick(() => document.getElementById(`desc-${props.name}`)?.focus())
}
async function saveDescription() {
  if (descDraft.value !== (t.value?.description || '')) await set({ description: descDraft.value })
  descEditing.value = false
}
async function setStatus(status: Status) {
  let reason: string | null = null
  if (status === 'Cancelled') {
    reason = await ui.ask({ title: __('Cancel task'), placeholder: __('Reason (optional)'), confirmLabel: __('Cancel task'), danger: true })
    if (reason === null) return
  }
  await set(reason ? { status, reason } : { status })
}

const ACTIONS: Record<string, { label: string; primary?: boolean; danger?: boolean; ask?: { title: string; placeholder: string; needText?: boolean; confirm: string } }> = {
  accept: { label: 'Accept', primary: true },
  complete: { label: 'Complete', primary: true },
  confirm: { label: 'Confirm, it works', primary: true },
  reopen: { label: 'Reopen' },
  request_info: { label: 'Ask for details', ask: { title: 'Ask the requester', placeholder: 'What information do you need?', needText: true, confirm: 'Send question' } },
  request_reopen: { label: 'Ask to reopen', ask: { title: 'Ask to reopen', placeholder: 'What is still not working?', needText: true, confirm: 'Send' } },
  duplicate: { label: 'Mark duplicate', ask: { title: 'Mark as duplicate', placeholder: 'Original task ID, e.g. FT-00012', needText: true, confirm: 'Mark duplicate' } },
  reject: { label: 'Reject', danger: true, ask: { title: 'Reject request', placeholder: 'Reason the requester will see', needText: true, confirm: 'Reject' } },
  withdraw: { label: 'Withdraw request', danger: true, ask: { title: 'Withdraw request', placeholder: 'Reason (optional)', confirm: 'Withdraw' } },
  archive: { label: 'Archive' },
  restore: { label: 'Restore' },
}
const actionList = computed(() => (can.value?.actions || []).filter((a) => ACTIONS[a]))
const mainActions = computed(() => actionList.value.filter((a) => !['archive', 'restore', 'duplicate', 'reject'].includes(a)))
const moreActions = computed(() => actionList.value.filter((a) => ['archive', 'restore', 'duplicate', 'reject'].includes(a)))

async function run(action: string) {
  const def = ACTIONS[action]
  let reason: string | null = null
  const values: Record<string, any> = {}
  if (def.ask) {
    reason = await ui.ask({ title: __(def.ask.title), placeholder: __(def.ask.placeholder), needText: def.ask.needText, confirmLabel: __(def.ask.confirm), danger: def.danger })
    if (reason === null) return
    if (action === 'duplicate') {
      const id = reason.trim().toUpperCase()
      values.duplicate_of = /^\d+$/.test(id) ? 'FT-' + id.padStart(5, '0') : id
      reason = null
    }
  }
  if (action === 'accept') values.assigned_to = t.value?.assigned_to || me
  busyAction.value = action
  try {
    await store.action(props.name, action, reason, values)
    timeline.value?.load()
    const done: Record<string, string> = { accept: __('Accepted'), complete: __('Completed'), confirm: __('Thank you! Marked as confirmed.'), request_info: __('Question sent'), request_reopen: __('Request sent'), withdraw: __('Request withdrawn') }
    if (done[action]) ui.toast(done[action], 'success')
  } catch (e) {
    ui.error(e)
  } finally {
    busyAction.value = null
  }
}

async function copyLink() {
  const url = `${location.origin}/flowtask/task/${props.name}`
  try {
    await navigator.clipboard.writeText(url)
    ui.toast(__('Link copied'), 'success')
  } catch {
    ui.toast(url)
  }
}
async function close() {
  if (dirty.value) {
    const ok = await ui.ask({ title: __('Discard changes?'), text: __('The description has unsaved changes.'), confirmLabel: __('Discard'), danger: true })
    if (ok === null) return
  }
  descEditing.value = false
  emit('close')
}
async function addTag() {
  const tag = tagDraft.value.trim()
  if (!tag || !t.value) return
  tagDraft.value = ''
  try {
    const fresh = await call<Task>('tasks.set_tags', { name: props.name, tags: [...(t.value.tags || []), tag] })
    store.upsert([fresh])
  } catch (e) {
    ui.error(e)
  }
}
async function removeTag(tag: string) {
  try {
    const fresh = await call<Task>('tasks.set_tags', { name: props.name, tags: (t.value?.tags || []).filter((x) => x !== tag) })
    store.upsert([fresh])
  } catch (e) {
    ui.error(e)
  }
}
function addFollower(user: string | null) {
  if (!user || !t.value) return
  set({ followers: [...new Set([...(t.value.followers || []), user])] })
}
function removeFollower(user: string) {
  set({ followers: (t.value?.followers || []).filter((u) => u !== user) })
}
function onPaste(e: ClipboardEvent) {
  const target = e.target as HTMLElement
  if (target.closest('textarea,input')) return
  const list = Array.from(e.clipboardData?.files || [])
  if (list.length && can.value?.follow) {
    e.preventDefault()
    attachments.value?.send(list)
  }
}
function beforeUnload(e: BeforeUnloadEvent) {
  if (dirty.value) e.preventDefault()
}
onMounted(() => {
  window.addEventListener('paste', onPaste)
  window.addEventListener('beforeunload', beforeUnload)
})
onBeforeUnmount(() => {
  window.removeEventListener('paste', onPaste)
  window.removeEventListener('beforeunload', beforeUnload)
})
defineExpose({ close })
</script>

<template>
  <div class="flex h-full min-h-0 flex-col">
    <header class="flex h-14 shrink-0 items-center gap-1 border-b border-line px-3 sm:px-4">
      <template v-if="t?.parent">
        <button type="button" class="max-w-44 truncate text-13 text-muted hover:text-ink" @click="openTask(t.parent.name)">{{ t.parent.title }}</button>
        <ChevronRight class="size-3.5 shrink-0 text-faint" />
      </template>
      <span class="font-mono text-13 text-muted">{{ name }}</span>
      <Lock v-if="t?.visibility === 'Private'" class="ml-1 size-3.5 text-faint" :aria-label="__('Personal task')" />
      <div class="ml-auto flex items-center gap-0.5">
        <IconBtn :label="__('Copy link')" @click="copyLink"><Copy class="size-4" /></IconBtn>
        <IconBtn v-if="mode === 'drawer'" :label="__('Open full page')" @click="router.push({ name: 'task', params: { name } })"><Maximize2 class="size-4" /></IconBtn>
        <Popover v-if="moreActions.length" :width="200" placement="bottom-end">
          <template #trigger><IconBtn :label="__('More actions')"><Ellipsis class="size-4" /></IconBtn></template>
          <template #default="{ close: closeMenu }">
            <MenuList
              :options="moreActions.map((a) => ({ value: a, label: __(ACTIONS[a].label), danger: ACTIONS[a].danger, icon: a === 'archive' ? Archive : a === 'restore' ? ArchiveRestore : undefined }))"
              @pick="(a) => (closeMenu(), run(a))"
            />
          </template>
        </Popover>
        <IconBtn v-if="mode === 'drawer'" :label="__('Close') + ' (Esc)'" @click="close"><X class="size-4" /></IconBtn>
      </div>
    </header>

    <div v-if="state === 'loading' && !t" class="space-y-4 p-6" aria-hidden="true">
      <span class="skeleton block h-6 w-3/4" /><span class="skeleton block h-4 w-1/2" /><span class="skeleton block h-24 w-full" />
    </div>
    <EmptyState v-else-if="state === 'missing' || !t" :title="__('Task not found')" :text="__('It was deleted, or you do not have access to it.')" />

    <div v-else class="min-h-0 flex-1 overflow-y-auto">
      <div class="mx-auto flex max-w-3xl flex-col gap-5 px-4 py-5 sm:px-6">
        <div v-if="isRequester && t.waiting_on === 'Requester'" class="flex items-start gap-2.5 rounded-lg border border-warning/40 bg-warning/8 px-3.5 py-3 text-13">
          <HelpCircle class="mt-0.5 size-4 shrink-0 text-warning" />
          <div class="flex-1"><p class="font-medium">{{ __('The developer needs more information') }}</p><p class="text-muted">{{ __('Reply in the comments below. The request continues after your answer.') }}</p></div>
          <Btn size="sm" @click="composer?.focus()">{{ __('Reply') }}</Btn>
        </div>
        <div v-if="isRequester && t.status === 'Done' && !t.confirmed_on" class="flex items-start gap-2.5 rounded-lg border border-success/40 bg-success/8 px-3.5 py-3 text-13">
          <Check class="mt-0.5 size-4 shrink-0 text-success" />
          <div class="flex-1"><p class="font-medium">{{ __('The work is done') }}</p><p class="text-muted">{{ __('Check it and confirm, or ask to reopen if something is still wrong.') }}</p></div>
        </div>
        <div v-if="staff && t.reopen_requested" class="flex items-start gap-2.5 rounded-lg border border-danger/40 bg-danger/5 px-3.5 py-3 text-13">
          <RotateCcw class="mt-0.5 size-4 shrink-0 text-danger" />
          <div class="flex-1"><p class="font-medium">{{ __('The requester asked to reopen') }}</p><p v-if="t.reopen_reason" class="text-muted">{{ t.reopen_reason }}</p></div>
        </div>

        <div>
          <textarea
            v-if="can?.edit"
            v-model="titleDraft"
            rows="1"
            class="block w-full resize-none bg-transparent text-title font-semibold tracking-[-0.01em] text-ink outline-none [field-sizing:content]"
            :aria-label="__('Title')"
            maxlength="240"
            @blur="saveTitle"
            @keydown.enter.prevent="($event.target as HTMLTextAreaElement).blur()"
            @keydown.escape.stop="((titleDraft = t.title), ($event.target as HTMLTextAreaElement).blur())"
          />
          <h1 v-else class="text-title font-semibold tracking-[-0.01em] text-ink">{{ t.title }}</h1>
          <p class="mt-1 text-meta text-faint">
            {{ __('Created {0} by {1}', relative(t.creation), store.users[t.owner]?.full_name || t.owner) }}
            <template v-if="t.completed_on"> · {{ __('Completed {0}', formatDateTime(t.completed_on)) }}</template>
            <template v-if="t.confirmed_on"> · {{ __('Confirmed') }}</template>
          </p>
        </div>

        <div v-if="mainActions.length" class="flex flex-wrap gap-2">
          <Btn v-for="a in mainActions" :key="a" size="sm" :variant="ACTIONS[a].primary ? 'primary' : ACTIONS[a].danger ? 'ghost' : 'secondary'" :loading="busyAction === a" @click="run(a)">
            {{ __(ACTIONS[a].label) }}
          </Btn>
        </div>

        <dl class="grid grid-cols-[112px_1fr] items-center gap-x-3 gap-y-1.5 text-13 sm:grid-cols-[112px_1fr_112px_1fr]">
          <dt class="text-muted">{{ __('Status') }}</dt>
          <dd>
            <StatusPicker v-if="can?.plan" :status="t.status" show-label @change="setStatus" />
            <span v-else class="inline-flex items-center gap-1.5 px-1"><StatusIcon :status="t.status" />{{ __(t.status) }}</span>
          </dd>
          <template v-if="staff">
            <dt class="text-muted">{{ __('Priority') }}</dt>
            <dd><PriorityPicker :priority="t.priority" show-label :disabled="!can?.plan" @change="(p) => set({ priority: p })" /></dd>
          </template>
          <dt class="text-muted">{{ __('Assignee') }}</dt>
          <dd><AssigneePicker :user="t.assigned_to" show-label :disabled="!can?.plan || t.visibility === 'Private'" @change="(u) => set({ assigned_to: u })" /></dd>
          <dt class="text-muted">{{ __('Due date') }}</dt>
          <dd><DuePicker :date="t.due_date" :status="t.status" show-empty :disabled="!can?.plan" @change="(d) => set({ due_date: d })" /></dd>
          <template v-if="staff">
            <dt class="text-muted">{{ __('Project') }}</dt>
            <dd><ProjectPicker :project="t.project" show-empty :disabled="!can?.plan" @change="(p) => set({ project: p })" /></dd>
          </template>
          <dt class="text-muted">{{ __('Type') }}</dt>
          <dd><TypePicker :type="t.task_type" show-label :disabled="!can?.edit" :requester="!staff" :personal="t.visibility === 'Private'" @change="(v) => set({ task_type: v })" /></dd>
          <template v-if="t.visibility !== 'Private'">
            <dt class="text-muted">{{ __('Requester') }}</dt>
            <dd class="flex min-w-0 items-center gap-1.5 px-1">
              <Avatar :user="store.users[t.requested_by || '']" :name="t.requested_by" :size="18" />
              <span class="truncate">{{ store.users[t.requested_by || '']?.full_name || t.requested_by }}</span>
              <span v-if="t.department" class="truncate text-faint">· {{ t.department }}</span>
            </dd>
            <dt class="text-muted">{{ __('Urgency') }}</dt>
            <dd>
              <select
                v-if="can?.edit"
                :value="t.requested_urgency"
                class="rounded-md bg-transparent px-1 py-0.5 text-13 hover:bg-hover"
                :aria-label="__('Requested urgency')"
                @change="set({ requested_urgency: ($event.target as HTMLSelectElement).value })"
              >
                <option v-for="u in URGENCIES" :key="u" :value="u">{{ __(u) }}</option>
              </select>
              <span v-else class="px-1">{{ __(t.requested_urgency) }}</span>
            </dd>
          </template>
          <template v-if="staff">
            <dt class="text-muted">{{ __('Estimate') }}</dt>
            <dd>
              <input
                type="number"
                min="0"
                step="15"
                :value="t.estimated_minutes || ''"
                :placeholder="__('minutes')"
                :disabled="!can?.plan"
                class="w-24 rounded-md bg-transparent px-1 py-0.5 text-13 hover:bg-hover focus:bg-surface focus:outline-none"
                :aria-label="__('Estimate in minutes')"
                @change="set({ estimated_minutes: Number(($event.target as HTMLInputElement).value) || null })"
              />
            </dd>
          </template>
          <dt class="text-muted">{{ __('Followers') }}</dt>
          <dd class="flex flex-wrap items-center gap-1 sm:col-span-3">
            <span v-for="f in t.followers || []" :key="f" class="group inline-flex items-center gap-1 rounded-full bg-surface py-0.5 pr-1.5 pl-0.5">
              <Avatar :user="store.users[f]" :name="f" :size="18" /><span class="text-meta">{{ store.users[f]?.full_name || f }}</span>
              <button v-if="can?.follow" type="button" class="text-faint hover:text-ink" :aria-label="__('Remove')" @click="removeFollower(f)"><X class="size-3" /></button>
            </span>
            <AssigneePicker v-if="can?.follow" purpose="follow" :allow-none="false" @change="addFollower">
              <button type="button" class="inline-flex h-6 items-center gap-1 rounded-full px-2 text-meta text-muted hover:bg-hover"><Plus class="size-3" />{{ __('Add') }}</button>
            </AssigneePicker>
          </dd>
          <template v-if="staff">
            <dt class="text-muted">{{ __('Tags') }}</dt>
            <dd class="flex flex-wrap items-center gap-1 sm:col-span-3">
              <span v-for="tag in t.tags" :key="tag" class="inline-flex items-center gap-1 rounded-full border border-line px-2 py-0.5 text-meta">
                {{ tag }}<button v-if="can?.plan" type="button" class="text-faint hover:text-ink" :aria-label="__('Remove')" @click="removeTag(tag)"><X class="size-3" /></button>
              </span>
              <form v-if="can?.plan" @submit.prevent="addTag"><input v-model="tagDraft" :placeholder="__('Add tag')" class="h-6 w-24 rounded-md bg-transparent px-1.5 text-meta outline-none placeholder:text-faint focus:bg-surface" :aria-label="__('Add tag')" /></form>
            </dd>
          </template>
        </dl>

        <section>
          <h3 class="mb-1.5 text-13 font-medium text-muted">{{ __('Description') }}</h3>
          <div v-if="descEditing">
            <textarea
              :id="`desc-${name}`"
              v-model="descDraft"
              rows="6"
              class="block w-full resize-y rounded-md border border-line bg-canvas px-3 py-2 text-body outline-none focus:border-accent"
              @keydown.meta.enter.prevent="saveDescription"
              @keydown.ctrl.enter.prevent="saveDescription"
              @keydown.escape.stop="descEditing = false"
            />
            <div class="mt-1.5 flex justify-end gap-1.5">
              <Btn size="sm" variant="ghost" @click="descEditing = false">{{ __('Cancel') }}</Btn>
              <Btn size="sm" variant="primary" @click="saveDescription">{{ __('Save') }}</Btn>
            </div>
          </div>
          <div
            v-else
            class="rich min-h-10 rounded-md px-1 py-1 text-body break-words"
            :class="can?.edit && 'cursor-text hover:bg-hover/50'"
            :role="can?.edit ? 'button' : undefined"
            :tabindex="can?.edit ? 0 : undefined"
            @click="editDescription"
            @keydown.enter="editDescription"
          >
            <div v-if="t.description" v-html="renderRich(t.description, store.users)" />
            <span v-else class="text-faint">{{ can?.edit ? __('Add a description…') : __('No description') }}</span>
          </div>
        </section>

        <Checklist :task="name" :items="checklist" :editable="!!can?.plan" />
        <Subtasks v-if="staff" :task="t" :subtasks="subtasks" :editable="!!can?.plan" @changed="store.fetchTask(name, true)" />

        <section>
          <h3 class="mb-1.5 text-13 font-medium text-muted">{{ __('Attachments') }}</h3>
          <Attachments ref="attachments" :files="files" doctype="FlowTask Task" :docname="name" :can-upload="can?.follow" :can-delete="(f) => !!can?.follow && (staff || f.owner === me)" @changed="store.fetchTask(name, true)" />
        </section>

        <section v-if="staff && can?.track_time">
          <h3 class="mb-1.5 text-13 font-medium text-muted">{{ __('Time') }}</h3>
          <TimeTracker :task="t" />
        </section>

        <section class="border-t border-line pt-5">
          <Timeline ref="timeline" :task="name" />
          <div class="sticky bottom-0 mt-4 bg-canvas pt-2 pb-3">
            <Composer ref="composer" :task="name" :can-internal="!!can?.internal" @posted="timeline?.load()" />
          </div>
        </section>
      </div>
    </div>
  </div>
</template>
