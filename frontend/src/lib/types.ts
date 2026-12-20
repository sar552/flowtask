export type Level = 'manager' | 'developer' | 'requester'
export type Status = 'Inbox' | 'To Do' | 'In Progress' | 'Waiting' | 'In Review' | 'Done' | 'Cancelled'
export type Priority = 'Urgent' | 'High' | 'Medium' | 'Low' | 'No Priority'
export type Urgency = 'Low' | 'Medium' | 'High' | 'Urgent'

export interface UserCard {
  name: string
  full_name: string
  image?: string | null
}

export interface TaskType {
  name: string
  type_name: string
  icon: string
  color: string
  is_personal: 0 | 1
  requester_can_select: 0 | 1
  disabled: 0 | 1
  sort_order: number
}

export interface FileInfo {
  name: string
  file_name: string
  file_url: string
  file_size?: number
  owner?: string
  creation?: string
}

export interface ChecklistItem {
  name?: string
  title: string
  done: 0 | 1
  done_by?: string | null
  done_on?: string | null
}

export interface Task {
  name: string
  title: string
  status: Status
  task_type: string
  requested_urgency: Urgency
  requested_by: string | null
  visibility: 'Standard' | 'Private'
  archived: 0 | 1
  modified: string
  creation: string
  owner: string
  completed_on: string | null
  confirmed_on: string | null
  waiting_on: '' | 'Requester' | 'Other' | null
  reopen_requested: 0 | 1
  parent_task: string | null
  department?: string | null
  assigned_to?: string | null
  due_date?: string | null
  priority?: Priority
  project?: string | null
  team?: string | null
  start_date?: string | null
  estimated_minutes?: number | null
  actual_minutes?: number | null
  rank?: number | null
  day_order?: number | null
  duplicate_of?: string | null
  tags: string[]
  comments: number
  attachments: number | FileInfo[]
  subtasks: [number, number] | Task[]
  checklist: [number, number] | ChecklistItem[]
  // detail only
  description?: string | null
  followers?: string[]
  reopen_reason?: string | null
  parent?: { name: string; title: string; status: Status } | null
  project_info?: { name: string; project_name: string; color: string; icon: string } | null
  can?: {
    edit: boolean
    plan: boolean
    comment: boolean
    internal: boolean
    follow: boolean
    track_time: boolean
    actions: string[]
  }
}

export interface TaskPage {
  tasks: Task[]
  has_more: boolean
  users: Record<string, UserCard>
}

export interface Project {
  name: string
  project_name: string
  icon: string
  color: string
  project_owner: string | null
  team: string | null
  visibility: 'Team' | 'Members'
  start_date: string | null
  target_date: string | null
  archived: 0 | 1
  description: string | null
  members: string[]
  progress?: { open: number; done: number; total: number }
}

export interface TimelineItem {
  kind: 'comment' | 'note' | 'activity'
  name: string
  owner: string
  creation: string
  content?: string
  edited_on?: string | null
  activity_type?: string
  from_value?: string | null
  to_value?: string | null
  reason?: string | null
  files: FileInfo[]
}

export interface Prefs {
  theme: 'System' | 'Light' | 'Dark'
  language: '' | 'uz' | 'ru' | 'en'
  sidebar_collapsed: 0 | 1
  email_notifications: 0 | 1
  notify_assignment: 0 | 1
  notify_status: 0 | 1
  notify_comment: 0 | 1
  notify_due: 0 | 1
  favorite_projects: string[]
  list_columns: string[]
}

export interface Filters {
  status?: Status[]
  priority?: Priority[]
  task_type?: string[]
  project?: string[]
  assigned_to?: string[]
  requested_by?: string[]
  tags?: string[]
  overdue?: boolean
  completed?: boolean
  created_from?: string
  created_to?: string
  due_from?: string
  due_to?: string
  archived?: boolean
}

export interface Boot {
  user: { name: string; full_name: string; image: string | null; email: string; level: Level; desk: 0 | 1 }
  lang: 'uz' | 'ru' | 'en'
  messages: Record<string, string>
  prefs: Prefs
  settings: { workspace_name: string; requester_can_cancel: 0 | 1; send_email_notifications: 0 | 1 }
  task_types: TaskType[]
  timezone: string
  server_now: string
  csrf_token: string
  site_name: string
  socketio_port: number | null
  developer_mode: 0 | 1
}
