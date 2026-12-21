<script setup lang="ts">
import { computed, ref } from 'vue'
import { CircleCheck, HelpCircle, MoreHorizontal, UserCheck } from '@lucide/vue'
import Popover from '@/components/ui/Popover.vue'
import MenuList from '@/components/ui/MenuList.vue'
import AcceptForm from './AcceptForm.vue'
import { __ } from '@/lib/i18n'
import { normalizeTaskId } from '@/lib/taskId'
import { useSession } from '@/stores/session'
import { useTasks } from '@/stores/tasks'
import { useUI } from '@/stores/ui'

/** Triage buttons on an Inbox row: no need to open the task. */
const props = defineProps<{ name: string }>()
const store = useTasks()
const session = useSession()
const ui = useUI()

/** accepting is the assignee's once the request is given to someone; cancelling also the giver's */
const work = computed(() => store.byName[props.name]?.can_work !== false)
const write = computed(() => store.byName[props.name]?.can_write !== false)
const menu = computed(() => [
  ...(work.value
    ? [
        { value: 'take', label: __('Accept and assign to me') },
        { value: 'accept', label: __('Accept…'), icon: CircleCheck },
        { value: 'info', label: __('Ask for more information'), icon: HelpCircle },
      ]
    : []),
  ...(write.value ? [{ value: 'duplicate', label: __('Mark as duplicate') }, { value: 'reject', label: __('Reject'), danger: true }] : []),
])

const accepting = ref(false)
const acceptBusy = ref(false)

async function run(action: string, reason?: string | null, values?: Record<string, any>, done?: string) {
  try {
    await store.action(props.name, action, reason, values)
    if (done) ui.toast(done, 'success')
    return true
  } catch (e) {
    ui.error(e)
    return false
  }
}
/** The form stays open if the server refuses, so nothing typed is lost. */
async function accept(values: Record<string, string>) {
  acceptBusy.value = true
  const ok = await run('accept', null, values, __('Accepted'))
  acceptBusy.value = false
  if (ok) accepting.value = false
}
async function more(value: string) {
  if (value === 'info') {
    const text = await ui.ask({ title: __('Ask for more information'), text: __('The requester sees this question and gets a notification.'), placeholder: __('What do you need to know?'), confirmLabel: __('Send question'), needText: true })
    if (text) run('request_info', text, undefined, __('Question sent'))
  } else if (value === 'duplicate') {
    const original = await ui.ask({ title: __('Mark as duplicate'), text: __('Enter the ID of the original task, for example FT-00012.'), placeholder: 'FT-00000', confirmLabel: __('Mark as duplicate'), needText: true })
    if (original) run('duplicate', null, { duplicate_of: normalizeTaskId(original) }, __('Marked as duplicate'))
  } else if (value === 'reject') {
    const reason = await ui.ask({ title: __('Reject request'), text: __('The requester will see the reason.'), placeholder: __('Reason'), confirmLabel: __('Reject'), danger: true, needText: true })
    if (reason) run('reject', reason, undefined, __('Request rejected'))
  }
}
</script>

<template>
  <div class="flex items-center gap-0.5 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100" @click.stop>
    <button v-if="work" type="button" class="hidden h-7 items-center gap-1 rounded-md px-2 text-13 text-muted hover:bg-canvas hover:text-ink sm:inline-flex" :title="__('Accept and assign to me')" @click="run('accept', null, { assigned_to: session.user.name }, __('Accepted'))">
      <UserCheck class="size-3.5" /><span class="hidden xl:inline">{{ __('Take') }}</span>
    </button>
    <button v-if="work" type="button" class="hidden h-7 items-center gap-1 rounded-md px-2 text-13 text-muted hover:bg-canvas hover:text-ink sm:inline-flex" :title="__('Accept…')" @click="accepting = true">
      <CircleCheck class="size-3.5" /><span class="hidden xl:inline">{{ __('Accept…') }}</span>
    </button>
    <AcceptForm :name="name" :open="accepting" :busy="acceptBusy" @close="accepting = false" @accept="accept" />
    <Popover v-if="menu.length" :width="210" placement="bottom-end">
      <template #trigger><button type="button" class="inline-flex size-7 items-center justify-center rounded-md text-muted hover:bg-canvas hover:text-ink" :aria-label="__('More actions')"><MoreHorizontal class="size-4" /></button></template>
      <template #default="{ close }">
        <MenuList
          :options="menu"
          @pick="(v) => (close(), v === 'take' ? run('accept', null, { assigned_to: session.user.name }, __('Accepted')) : v === 'accept' ? (accepting = true) : more(v))"
        />
      </template>
    </Popover>
  </div>
</template>
