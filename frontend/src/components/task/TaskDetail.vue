<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { Archive, ArchiveRestore, ArrowLeft, Check, ChevronDown, ChevronRight, Copy, Ellipsis, GitBranch, HelpCircle, Lock, Maximize2, Plus, RotateCcw, Unlink, UserCheck, Users, X } from '@lucide/vue'
import Btn from '@/components/ui/Btn.vue'
import IconBtn from '@/components/ui/IconBtn.vue'
import Avatar from '@/components/ui/Avatar.vue'
import Popover from '@/components/ui/Popover.vue'
import MenuList from '@/components/ui/MenuList.vue'
import LoadError from '@/components/ui/LoadError.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import StatusPicker from './StatusPicker.vue'
import StatusIcon from './StatusIcon.vue'
import PriorityPicker from './PriorityPicker.vue'
import AssigneePicker from './AssigneePicker.vue'
import DuePicker from './DuePicker.vue'
import ProjectPicker from './ProjectPicker.vue'
import TeamPicker from './TeamPicker.vue'
import TypePicker from './TypePicker.vue'
import Attachments from './Attachments.vue'
import Checklist from './Checklist.vue'
import Subtasks from './Subtasks.vue'
import Timeline from './Timeline.vue'
import Composer from './Composer.vue'
import TimeTracker from './TimeTracker.vue'
import EstimatePicker from './EstimatePicker.vue'
import { useTasks } from '@/stores/tasks'
import { useSession } from '@/stores/session'
import { askCancelReason } from '@/lib/cancel'
import { normalizeTaskId } from '@/lib/taskId'
import { useUI } from '@/stores/ui'
import { useNotifications } from '@/stores/notifications'
import { __, count } from '@/lib/i18n'
import { URGENCIES, statusChoices, statusExclude } from '@/lib/meta'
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
const state = ref<'loading' | 'ready' | 'missing' | 'error'>('loading')
const loadError = ref<unknown>(null)
const busyAction = ref<string | null>(null)
const t = computed<Task | undefined>(() => store.byName[props.name])
// developers, managers and workers do tasks; what a worker may read is limited by the server
const staff = session.doesWork
const me = session.user.name

const titleDraft = ref('')
const descEditing = ref(false)
const descDraft = ref('')
const tagDraft = ref('')
const tagOpen = ref(false)
const tagInput = ref<HTMLInputElement | null>(null)
const composer = ref<InstanceType<typeof Composer> | null>(null)
const timeline = ref<InstanceType<typeof Timeline> | null>(null)
const attachments = ref<InstanceType<typeof Attachments> | null>(null)
const root = ref<HTMLElement | null>(null)

/** Two columns from this panel width up; below it one column (the owner picked the split, 2026-12-27). */
const WIDE_PX = 768
const body = ref<HTMLElement | null>(null)
// where the fields move to when the panel is wide
const sideWork = ref<HTMLElement | null>(null)
const sideRest = ref<HTMLElement | null>(null)
// wide until measured: a panel that is not laid out (tests) reads 0 and keeps it
const wide = ref(true)
const detailsOpen = ref(false)
let resize: ResizeObserver | undefined
function measure(width: number) {
  if (width > 0) wide.value = width >= WIDE_PX
}
watch(body, (el) => {
  resize?.disconnect()
  if (!el) return
  measure(el.clientWidth)
  resize = new ResizeObserver(([entry]) => measure(entry.contentRect.width))
  resize.observe(el)
})
onBeforeUnmount(() => resize?.disconnect())
/** A personal task of someone who plans nothing has neither Request nor Organize fields: no Details then. */
const hasDetails = computed(() => t.value?.visibility !== 'Private' || staff)
/** The folded "Details" line on a narrow panel: who asked, what kind, how urgent. */
const detailsSummary = computed(() => {
  const task = t.value
  if (!task || task.visibility === 'Private') return ''
  return [store.users[task.requested_by || '']?.full_name || task.requested_by, __(task.task_type), __(task.requested_urgency)].filter(Boolean).join(' · ')
})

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
    // A dropped connection is not a missing task: say what happened and offer a retry.
    loadError.value = e
    if (store.byName[props.name]) {
      state.value = 'ready'
      ui.error(e)
    } else state.value = 'error'
  }
}
watch(() => props.name, load, { immediate: true })
/** While the title is being typed, someone else's rename waits: the typed text wins on save. */
const titleFocused = ref(false)
watch(
  () => t.value?.title,
  (v, old) => {
    if (v === undefined) return
    if (!titleFocused.value || titleDraft.value === old) titleDraft.value = v
  },
)

const can = computed(() => t.value?.can)
/** The status menu: every move for whoever works the task, only cancelling for whoever just plans it. */
const statusRights = computed(() => (t.value ? { status: t.value.status, can_work: !!can.value?.work, can_write: !!can.value?.plan } : null))
const statusMenu = computed(() => (statusRights.value ? { choices: statusChoices(statusRights.value), exclude: statusExclude(statusRights.value) } : { choices: [], exclude: [] }))
/** A task given to someone else: say whose work it is, so missing buttons are not a puzzle. */
const ownerNote = computed(() => {
  const task = t.value
  if (!staff || !task?.assigned_to || task.assigned_to === me || task.visibility === 'Private' || can.value?.work) return ''
  const name = store.users[task.assigned_to]?.full_name || task.assigned_to
  return can.value?.plan ? __('Only {0} can change the status of this task', name) : __('This task is assigned to {0}. You can read it and comment.', name)
})
const files = computed(() => (Array.isArray(t.value?.attachments) ? (t.value!.attachments as FileInfo[]) : []))
const checklist = computed(() => (Array.isArray(t.value?.checklist) && typeof (t.value!.checklist as any)[0] !== 'number' ? (t.value!.checklist as ChecklistItem[]) : []))
const subtasks = computed(() => (Array.isArray(t.value?.subtasks) && typeof (t.value!.subtasks as any)[0] !== 'number' ? (t.value!.subtasks as Task[]) : []))
const isRequester = computed(() => !!t.value && (t.value.requested_by === me || t.value.owner === me))
const descDirty = computed(() => descEditing.value && descDraft.value !== (t.value?.description || ''))
/** Typed and not saved: the description, or a comment being edited. */
const dirty = computed(() => descDirty.value || !!timeline.value?.editDirty)
const dirtyText = () => (descDirty.value ? __('The description has unsaved changes.') : __('Your comment edit is not saved.'))
function dropEdits() {
  descEditing.value = false
  timeline.value?.cancelEdit()
}

/** Organize fields left empty stay out of sight until asked (the owner, 2026-12-27: hide what is rarely used).
 *  A filled one always shows, so setting a field never makes it vanish. Open or closed is kept on this device. */
const MORE_KEY = 'flowtask.detail.more'
function readMore() {
  try {
    return localStorage.getItem(MORE_KEY) === '1'
  } catch {
    return false // site storage blocked: start closed
  }
}
const moreOpen = ref(readMore())
function toggleMore() {
  moreOpen.value = !moreOpen.value
  try {
    localStorage.setItem(MORE_KEY, moreOpen.value ? '1' : '0')
  } catch {
    // private mode: the choice lasts for this panel only
  }
}
const organize = computed(() => {
  const task = t.value
  return {
    start: !!task?.start_date,
    estimate: !!task?.estimated_minutes,
    project: !!task?.project,
    team: !!task?.team || !session.isStaff,
    followers: !!task?.followers?.length,
    tags: !!task?.tags?.length || tagOpen.value,
  }
})
const emptyOrganize = computed(() => Object.values(organize.value).filter((v) => !v).length)
/** The Organize heading shows once any of its fields does (a non-staff has no Team field: it counts as filled). */
const organizeShown = computed(() => moreOpen.value || Object.entries(organize.value).some(([k, v]) => v && (k !== 'team' || session.isStaff)))
/** The class that hides an empty Organize field while the group is closed. */
const hideEmpty = (filled: boolean) => (!filled && !moreOpen.value ? 'hidden' : undefined)

/** Empty lists give way to one row of small buttons (2026-12-27); pressing one opens its list for typing. */
const checklistBox = ref<InstanceType<typeof Checklist> | null>(null)
const subtasksBox = ref<InstanceType<typeof Subtasks> | null>(null)
const listOpened = ref<{ checklist?: boolean; subtasks?: boolean }>({})
watch(() => props.name, () => (listOpened.value = {}))
const showChecklist = computed(() => checklist.value.length > 0 || !!listOpened.value.checklist)
const showSubtasks = computed(() => staff && (subtasks.value.length > 0 || !!listOpened.value.subtasks))
// once a file went up the section stays: the upload leaves its list before the task reloads with the file
const filesSeen = ref(false)
watch(() => attachments.value?.uploading, (v) => v && (filesSeen.value = true))
watch(() => props.name, () => (filesSeen.value = false))
const showFiles = computed(() => files.value.length > 0 || !!attachments.value?.uploading || filesSeen.value)
const addButtons = computed(() => ({
  checklist: !showChecklist.value && !!can.value?.plan,
  subtasks: staff && !showSubtasks.value && !!can.value?.plan,
  file: !showFiles.value && !!can.value?.follow,
}))
function openList(which: 'checklist' | 'subtasks') {
  listOpened.value = { ...listOpened.value, [which]: true }
  nextTick(() => (which === 'checklist' ? checklistBox : subtasksBox).value?.focus())
}
/** Files dropped anywhere on the panel are attached, like pasted ones; the attachments section and the
 *  comment box take their own drops first. Without this a dropped file would open in the browser tab. */
const dragging = ref(false)
function onDragOver(e: DragEvent) {
  if (e.defaultPrevented || !can.value?.follow || !Array.from(e.dataTransfer?.types || []).includes('Files')) return
  e.preventDefault()
  dragging.value = true
}
function onDragLeave(e: DragEvent) {
  if (!root.value?.contains(e.relatedTarget as Node | null)) dragging.value = false
}
function onDrop(e: DragEvent) {
  dragging.value = false
  if (e.defaultPrevented || !can.value?.follow) return
  const list = Array.from(e.dataTransfer?.files || [])
  if (!list.length) return
  e.preventDefault()
  attachments.value?.send(list)
  ui.toast(count(list.length, 'Attaching {0} file to {1}', 'Attaching {0} files to {1}', props.name))
}

async function set(values: Record<string, any>) {
  await store.update(props.name, values).catch(() => undefined)
}
async function saveTitle() {
  titleFocused.value = false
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
    if (!t.value) return
    reason = await askCancelReason([t.value])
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
// one filled button: the first primary step (Accept before Complete on an Inbox request)
const primaryAction = computed(() => mainActions.value.find((a) => ACTIONS[a].primary))
function urgencyClass(u?: string | null) {
  return u === 'Urgent' ? 'text-danger' : u === 'High' ? 'text-warning' : ''
}
const moreActions = computed(() => actionList.value.filter((a) => ['archive', 'restore', 'duplicate', 'reject'].includes(a)))
// changes made in the panel itself (spec §8: visibility and parent after creation); the server has the final word
const LOCAL_ACTIONS: Record<string, { label: string; icon: any }> = {
  make_personal: { label: 'Make personal', icon: Lock },
  make_standard: { label: 'Show to the team', icon: Users },
  set_parent: { label: 'Make a subtask of…', icon: GitBranch },
  remove_parent: { label: 'Remove from parent', icon: Unlink },
}
const localActions = computed(() => {
  const c = can.value
  if (!c) return []
  const out: string[] = []
  if (c.make_personal) out.push('make_personal')
  if (c.make_standard) out.push('make_standard')
  if (c.plan) {
    out.push('set_parent')
    if (t.value?.parent_task) out.push('remove_parent')
  }
  return out
})
const menuOptions = computed(() => [
  ...moreActions.value.map((a) => ({ value: a, label: __(ACTIONS[a].label), danger: ACTIONS[a].danger, icon: a === 'archive' ? Archive : a === 'restore' ? ArchiveRestore : undefined })),
  ...localActions.value.map((a) => ({ value: a, label: __(LOCAL_ACTIONS[a].label), icon: LOCAL_ACTIONS[a].icon })),
])
async function runLocal(action: string) {
  if (action === 'make_personal') return set({ visibility: 'Private' })
  if (action === 'make_standard') return set({ visibility: 'Standard' })
  if (action === 'remove_parent') return set({ parent_task: null })
  const answer = await ui.ask({ title: __('Make a subtask of'), placeholder: __('Parent task number, e.g. 12 or FT-00012'), needText: true, confirmLabel: __('Move') })
  if (answer === null) return
  await set({ parent_task: normalizeTaskId(answer) })
}

async function run(action: string) {
  const def = ACTIONS[action]
  let reason: string | null = null
  const values: Record<string, any> = {}
  if (def.ask) {
    reason = await ui.ask({ title: __(def.ask.title), placeholder: __(def.ask.placeholder), needText: def.ask.needText, confirmLabel: __(def.ask.confirm), danger: def.danger })
    if (reason === null) return
    if (action === 'duplicate') {
      values.duplicate_of = normalizeTaskId(reason)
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
    const ok = await ui.ask({ title: __('Discard changes?'), text: dirtyText(), confirmLabel: __('Discard'), danger: true })
    if (ok === null) return
  }
  dropEdits()
  emit('close')
}
function openTag() {
  tagOpen.value = true
  nextTick(() => tagInput.value?.focus())
}
async function addTag() {
  const tag = tagDraft.value.trim()
  if (!tag || !t.value) return
  tagDraft.value = ''
  if (t.value.tags?.includes(tag)) return
  try {
    // by difference: someone tagging the same task at the same time keeps their tag
    await store.tags(props.name, { add: [tag] })
  } catch (e) {
    tagDraft.value = tag
    ui.error(e)
  }
}
async function removeTag(tag: string) {
  try {
    await store.tags(props.name, { remove: [tag] })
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
/** A screenshot pasted anywhere in the task (also in the title or description) is attached to it.
 * The comment box takes its own pastes first; fields outside this task are left alone. */
function onPaste(e: ClipboardEvent) {
  if (e.defaultPrevented || !can.value?.follow) return
  const target = e.target as HTMLElement
  const inField = !!target?.closest?.('textarea,input,[contenteditable]')
  if (inField && !root.value?.contains(target)) return
  const list = Array.from(e.clipboardData?.files || [])
  if (!list.length) return
  e.preventDefault()
  attachments.value?.send(list)
  ui.toast(count(list.length, 'Attaching {0} file to {1}', 'Attaching {0} files to {1}', props.name))
}
function beforeUnload(e: BeforeUnloadEvent) {
  if (dirty.value) e.preventDefault()
}
/** Leaving this task in the app (sidebar, Back, another task) with an unsaved description asks
 *  first, like closing the panel does. Staying on the task (other query changes) does not ask. */
let removeGuard: (() => void) | undefined
onMounted(() => {
  window.addEventListener('paste', onPaste)
  window.addEventListener('beforeunload', beforeUnload)
  removeGuard = router.beforeEach(async (to) => {
    if (!dirty.value || to.query.task === props.name || to.params.name === props.name) return true
    const ok = await ui.ask({ title: __('Discard changes?'), text: dirtyText(), confirmLabel: __('Discard'), danger: true })
    if (ok === null) return false
    dropEdits()
    return true
  })
})
onBeforeUnmount(() => {
  window.removeEventListener('paste', onPaste)
  window.removeEventListener('beforeunload', beforeUnload)
  removeGuard?.()
})
defineExpose({ close })
</script>

<template>
  <div ref="root" class="flex h-full min-h-0 flex-col" :class="dragging && 'ring-2 ring-accent ring-inset'" @dragover="onDragOver" @dragleave="onDragLeave" @drop="onDrop">
    <header class="flex h-14 shrink-0 items-center gap-1 border-b border-line px-3 sm:px-4">
      <IconBtn v-if="mode === 'page'" class="-ml-1 mr-1" :label="__('Back')" @click="close"><ArrowLeft class="size-4" /></IconBtn>
      <template v-if="t?.parent">
        <button type="button" class="max-w-44 truncate text-13 text-muted hover:text-ink" @click="openTask(t.parent.name)">{{ t.parent.title }}</button>
        <ChevronRight class="size-3.5 shrink-0 text-faint" />
      </template>
      <span class="font-mono text-13 text-muted">{{ name }}</span>
      <Lock v-if="t?.visibility === 'Private'" class="ml-1 size-3.5 text-faint" :aria-label="__('Personal task')" />
      <div class="ml-auto flex items-center gap-0.5">
        <IconBtn :label="__('Copy link')" @click="copyLink"><Copy class="size-4" /></IconBtn>
        <IconBtn v-if="mode === 'drawer'" :label="__('Open full page')" @click="router.push({ name: 'task', params: { name } })"><Maximize2 class="size-4" /></IconBtn>
        <Popover v-if="menuOptions.length" :width="220" placement="bottom-end">
          <template #trigger><IconBtn :label="__('More actions')"><Ellipsis class="size-4" /></IconBtn></template>
          <template #default="{ close: closeMenu }">
            <MenuList :options="menuOptions" @pick="(a) => (closeMenu(), LOCAL_ACTIONS[a] ? runLocal(a) : run(a))" />
          </template>
        </Popover>
        <IconBtn v-if="mode === 'drawer'" :label="__('Close') + ' (Esc)'" @click="close"><X class="size-4" /></IconBtn>
      </div>
    </header>

    <div v-if="state === 'loading' && !t" class="space-y-4 p-6" aria-hidden="true">
      <span class="skeleton block h-6 w-3/4" /><span class="skeleton block h-4 w-1/2" /><span class="skeleton block h-24 w-full" />
    </div>
    <LoadError v-else-if="state === 'error'" :error="loadError" @retry="load" />
    <EmptyState v-else-if="state === 'missing' || !t" :title="__('Task not found')" :text="__('It was deleted, or you do not have access to it.')" />

    <!-- wide (the drawer on a big screen, the task page): the work on the left, the fields in a side column;
         narrow (phones, small laptops): one column, the main fields as pills, the rest under "Details" (2026-12-27).
         The fields are written where a narrow panel reads them and moved into the side column when wide, so the
         reading and Tab order always follow what is on screen. -->
    <div v-else ref="body" data-layout class="min-h-0 flex-1" :class="wide ? 'overflow-hidden' : 'overflow-y-auto'">
      <div class="flex" :class="wide ? ['h-full', mode === 'page' && 'mx-auto max-w-6xl'] : 'flex-col'">
        <div data-main class="flex min-w-0 flex-col gap-5" :class="wide ? 'flex-1 overflow-y-auto px-6 py-5 lg:px-7' : 'px-4 py-5 sm:px-6'">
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
              @focus="titleFocused = true"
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
            <Btn v-for="a in mainActions" :key="a" size="sm" :variant="a === primaryAction ? 'primary' : ACTIONS[a].danger ? 'ghost' : 'secondary'" :loading="busyAction === a" @click="run(a)">
              {{ __(ACTIONS[a].label) }}
            </Btn>
          </div>
          <p v-if="ownerNote" class="-mt-2 flex items-center gap-1.5 text-13 text-muted"><UserCheck class="size-3.5 shrink-0" />{{ ownerNote }}</p>
          <Teleport :to="sideWork" :disabled="!wide || !sideWork">
            <section data-prop-group :aria-label="__('Work')">
              <h3 class="prop-heading" :class="!wide && 'sr-only'">{{ __('Work') }}</h3>
              <dl :class="wide ? 'prop-stack' : 'prop-pills'">
                <dt>{{ __('Status') }}</dt>
                <dd>
                  <StatusPicker v-if="can?.plan && statusMenu.choices.length" :status="t.status" :exclude="statusMenu.exclude" show-label @change="setStatus" />
                  <span v-else class="inline-flex items-center gap-1.5 px-1"><StatusIcon :status="t.status" />{{ __(t.status) }}</span>
                </dd>
                <dt>{{ __('Assignee') }}</dt>
                <dd><AssigneePicker :user="t.assigned_to" show-label prompt-empty :empty-text="wide ? undefined : __('Assignee')" :disabled="!can?.plan || t.visibility === 'Private'" @change="(u) => set({ assigned_to: u })" /></dd>
                <template v-if="staff">
                  <dt>{{ __('Priority') }}</dt>
                  <dd><PriorityPicker :priority="t.priority" show-label prompt-empty :empty-text="wide ? undefined : __('Priority')" :disabled="!can?.plan" @change="(p) => set({ priority: p })" /></dd>
                </template>
                <dt>{{ __('Due date') }}</dt>
                <dd><DuePicker :date="t.due_date" :status="t.status" prompt-empty :empty-text="wide ? undefined : __('Due date')" :disabled="!can?.plan" @change="(d) => set({ due_date: d })" /></dd>
                <template v-if="t.visibility === 'Private'">
                  <dt>{{ __('Type') }}</dt>
                  <dd><TypePicker :type="t.task_type" show-label :disabled="!can?.edit" :personal="true" @change="(v) => set({ task_type: v })" /></dd>
                </template>
              </dl>
            </section>

          </Teleport>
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
              class="rich min-h-10 text-body break-words"
              :class="[t.description ? 'rounded-lg border border-line bg-surface/60 px-3.5 py-2.5' : 'rounded-md px-1 py-1', can?.edit && 'cursor-text hover:bg-hover/50']"
              :role="can?.edit ? 'button' : undefined"
              :tabindex="can?.edit ? 0 : undefined"
              @click="editDescription"
              @keydown.enter="editDescription"
            >
              <div v-if="t.description" v-html="renderRich(t.description, store.users)" />
              <span v-else class="text-faint">{{ can?.edit ? __('Add a description…') : __('No description') }}</span>
            </div>
          </section>
          <Teleport :to="sideRest" :disabled="!wide || !sideRest">
            <div v-if="hasDetails" class="flex flex-col gap-4">
              <button v-if="!wide" type="button" class="flex min-h-10 items-center gap-2 rounded-lg border border-line px-3 text-left text-13 text-muted hover:bg-hover" :aria-expanded="detailsOpen" @click="detailsOpen = !detailsOpen">
                <span class="min-w-0 flex-1 truncate">{{ detailsSummary }}</span>
                <span class="inline-flex shrink-0 items-center gap-1 font-medium text-accent">{{ __('Details') }}<ChevronDown class="size-3.5 transition-transform" :class="detailsOpen && 'rotate-180'" aria-hidden="true" /></span>
              </button>
              <div class="flex flex-col gap-4" :class="!wide && !detailsOpen && 'hidden'">
              <section v-if="t.visibility !== 'Private'" data-prop-group :aria-label="__('Request')">
                <h3 class="prop-heading">{{ __('Request') }}</h3>
                <dl :class="wide ? 'prop-stack' : 'prop-list'">
                  <dt>{{ __('Requester') }}</dt>
                  <dd class="flex min-w-0 items-center gap-1.5 px-1">
                    <Avatar :user="store.users[t.requested_by || '']" :name="t.requested_by" :size="18" />
                    <span class="min-w-0 truncate">{{ store.users[t.requested_by || '']?.full_name || t.requested_by }}</span>
                    <span v-if="t.department" class="min-w-0 truncate text-faint">· {{ t.department }}</span>
                  </dd>
                  <dt>{{ __('Type') }}</dt>
                  <dd><TypePicker :type="t.task_type" show-label :disabled="!can?.edit" :requester="!staff" :personal="false" @change="(v) => set({ task_type: v })" /></dd>
                  <dt :title="staff ? __('Chosen by the requester. The team decides the priority.') : undefined">{{ __('Requested urgency') }}</dt>
                  <dd>
                    <Popover v-if="can?.edit && !staff" :width="180">
                      <template #trigger>
                        <button type="button" class="rounded-md px-1 py-0.5 text-13 hover:bg-hover" :class="urgencyClass(t.requested_urgency)" :aria-label="__('Requested urgency') + ': ' + __(t.requested_urgency)">{{ __(t.requested_urgency) }}</button>
                      </template>
                      <template #default="{ close: closeMenu }">
                        <MenuList
                          :options="URGENCIES.map((u) => ({ value: u, label: __(u) }))"
                          :selected="t.requested_urgency"
                          @pick="(u) => (closeMenu(), u !== t?.requested_urgency && set({ requested_urgency: u }))"
                        />
                      </template>
                    </Popover>
                    <span v-else class="px-1" :class="urgencyClass(t.requested_urgency)">{{ __(t.requested_urgency) }}</span>
                  </dd>
                  <template v-if="!staff && t.followers?.length">
                    <dt>{{ __('Followers') }}</dt>
                    <dd class="flex flex-wrap items-center gap-1">
                      <span v-for="f in t.followers" :key="f" class="inline-flex items-center gap-1 rounded-full bg-surface py-0.5 pr-1.5 pl-0.5">
                        <Avatar :user="store.users[f]" :name="f" :size="18" /><span class="text-meta">{{ store.users[f]?.full_name || f }}</span>
                      </span>
                    </dd>
                  </template>
                </dl>
              </section>

              <section v-if="staff" data-prop-group :aria-label="__('Organize')">
                <h3 class="prop-heading" :class="!organizeShown && 'hidden'">{{ __('Organize') }}</h3>
                <dl :class="wide ? 'prop-stack' : 'prop-list'">
                  <dt :class="hideEmpty(organize.start)">{{ __('Start date') }}</dt>
                  <dd :class="hideEmpty(organize.start)"><DuePicker :date="t.start_date" :label="__('Start date')" prompt-empty no-overdue :disabled="!can?.plan" @change="(d) => set({ start_date: d })" /></dd>
                  <dt :class="hideEmpty(organize.estimate)">{{ __('Estimate') }}</dt>
                  <dd :class="hideEmpty(organize.estimate)"><EstimatePicker :minutes="t.estimated_minutes" :disabled="!can?.plan" @change="(m) => set({ estimated_minutes: m })" /></dd>
                  <dt :class="hideEmpty(organize.project)">{{ __('Project') }}</dt>
                  <dd :class="hideEmpty(organize.project)"><ProjectPicker :project="t.project" prompt-empty :disabled="!can?.plan" @change="(p) => set({ project: p })" /></dd>
                  <template v-if="session.isStaff">
                    <dt :class="hideEmpty(organize.team)">{{ __('Team') }}</dt>
                    <dd :class="hideEmpty(organize.team)"><TeamPicker :team="t.team" prompt-empty :disabled="!can?.plan" @change="(v) => set({ team: v })" /></dd>
                  </template>
                  <dt :class="hideEmpty(organize.followers)">{{ __('Followers') }}</dt>
                  <dd class="flex flex-wrap items-center gap-1" :class="hideEmpty(organize.followers)">
                    <span v-for="f in t.followers || []" :key="f" class="group inline-flex items-center gap-1 rounded-full bg-surface py-0.5 pr-1.5 pl-0.5">
                      <Avatar :user="store.users[f]" :name="f" :size="18" /><span class="text-meta">{{ store.users[f]?.full_name || f }}</span>
                      <button v-if="can?.manage_followers" type="button" class="text-faint hover:text-ink" :aria-label="__('Remove')" @click="removeFollower(f)"><X class="size-3" /></button>
                    </span>
                    <AssigneePicker v-if="can?.manage_followers" purpose="follow" :allow-none="false" @change="addFollower">
                      <button type="button" class="inline-flex h-6 items-center gap-1 rounded-md px-1 text-13 text-faint hover:bg-hover hover:text-ink"><Plus class="size-3.5" aria-hidden="true" />{{ __('Add') }}</button>
                    </AssigneePicker>
                    <span v-else-if="!t.followers?.length" class="px-1 text-faint">—</span>
                  </dd>
                  <dt :class="hideEmpty(organize.tags)">{{ __('Tags') }}</dt>
                  <dd class="flex flex-wrap items-center gap-1" :class="hideEmpty(organize.tags)">
                    <span v-for="tag in t.tags" :key="tag" class="inline-flex items-center gap-1 rounded-full border border-line px-2 py-0.5 text-meta">
                      {{ tag }}<button v-if="can?.plan" type="button" class="text-faint hover:text-ink" :aria-label="__('Remove')" @click="removeTag(tag)"><X class="size-3" /></button>
                    </span>
                    <template v-if="can?.plan">
                      <form v-if="tagOpen" @submit.prevent="addTag">
                        <input
                          ref="tagInput"
                          v-model="tagDraft"
                          :placeholder="__('Add tag')"
                          class="h-6 w-28 rounded-md bg-surface px-1.5 text-meta outline-none placeholder:text-faint"
                          :aria-label="__('Add tag')"
                          @blur="!tagDraft.trim() && (tagOpen = false)"
                          @keydown.escape.stop="((tagDraft = ''), (tagOpen = false))"
                        />
                      </form>
                      <button v-else type="button" class="inline-flex h-6 items-center gap-1 rounded-md px-1 text-13 text-faint hover:bg-hover hover:text-ink" @click="openTag"><Plus class="size-3.5" aria-hidden="true" />{{ __('Add') }}</button>
                    </template>
                    <span v-else-if="!t.tags?.length" class="px-1 text-faint">—</span>
                  </dd>
                </dl>
                <button v-if="emptyOrganize" type="button" class="mt-1 inline-flex h-7 items-center gap-1.5 rounded-md px-1 text-13 font-medium text-accent hover:bg-hover" :aria-expanded="moreOpen" @click="toggleMore">
                  <ChevronDown class="size-3.5 transition-transform" :class="moreOpen && 'rotate-180'" aria-hidden="true" />{{ moreOpen ? __('Hide empty fields') : count(emptyOrganize, '1 more field', '{0} more fields') }}
                </button>
              </section>
              </div>
            </div>
          </Teleport>
          <div v-if="addButtons.checklist || addButtons.subtasks || addButtons.file" data-add-row class="flex flex-wrap gap-1.5">
            <button v-if="addButtons.checklist" type="button" class="add-chip" @click="openList('checklist')"><Plus class="size-3.5" aria-hidden="true" />{{ __('Checklist') }}</button>
            <button v-if="addButtons.subtasks" type="button" class="add-chip" @click="openList('subtasks')"><Plus class="size-3.5" aria-hidden="true" />{{ __('Subtask') }}</button>
            <button v-if="addButtons.file" type="button" class="add-chip" @click="attachments?.browse()"><Plus class="size-3.5" aria-hidden="true" />{{ __('File') }}</button>
          </div>

          <Checklist v-if="showChecklist" ref="checklistBox" :task="name" :items="checklist" :editable="!!can?.plan" />
          <Subtasks v-if="showSubtasks" ref="subtasksBox" :task="t" :subtasks="subtasks" :editable="!!can?.plan" @changed="store.fetchTask(name, true)" />

          <!-- kept mounted when empty and hidden: pasted and dropped files and the "+ File" button go through it -->
          <section :class="!showFiles && 'hidden'">
            <h3 class="mb-1.5 text-13 font-medium text-muted">{{ __('Attachments') }}</h3>
            <Attachments ref="attachments" :files="files" doctype="FlowTask Task" :docname="name" :can-upload="can?.follow" @changed="store.fetchTask(name, true)" />
          </section>

          <section v-if="staff && can?.track_time">
            <h3 class="mb-1.5 text-13 font-medium text-muted">{{ __('Time') }}</h3>
            <TimeTracker :task="t" />
          </section>

          <section class="border-t border-line pt-5">
            <Timeline ref="timeline" :task="name" :internal="!!can?.internal" />
            <div class="sticky bottom-0 mt-4 bg-canvas pt-2 pb-3">
              <Composer ref="composer" :task="name" :can-internal="!!can?.internal" @posted="timeline?.load()" />
            </div>
          </section>
        </div>
        <div v-show="wide" data-side class="flex w-[268px] shrink-0 flex-col gap-5 overflow-y-auto border-l border-line bg-sidebar px-5 py-5">
          <div ref="sideWork" />
          <div ref="sideRest" />
        </div>
      </div>
    </div>
  </div>
</template>
