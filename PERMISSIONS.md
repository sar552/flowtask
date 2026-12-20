# Permissions

Who may see and change what in FlowTask, and where the server enforces it. The frontend hides
what a user cannot do, but every rule below is checked on the server: a hand-written API call
gets the same answer as the interface.

All rules live in [`flowtask/permissions.py`](flowtask/permissions.py) and are wired in through
`has_permission` and `permission_query_conditions` in [`hooks.py`](flowtask/hooks.py), so they also
apply to Desk, `frappe.get_list`, reports and REST calls, not only to the FlowTask API.

## Roles

| Role | Access level | Meant for |
|---|---|---|
| FlowTask Requester | requester | Employees who send requests and follow them |
| FlowTask Developer | developer | People who do the work |
| FlowTask Manager | manager | People who plan, assign and configure |
| System Manager | none, unless it also holds a FlowTask role | Keeps its Desk rights; sees no tasks, notes or time in FlowTask |
| Administrator | manager, sees everything | Site administrator |

A user with none of these roles has no FlowTask access: `/flowtask` refuses them and every API
call raises `PermissionError`. If a user holds several roles, the highest one counts.

"Staff" below means developers and managers.

## Which tasks a user can read

The same rule is used for single documents (`can_read_task`) and for lists, search, counts,
calendar and reports (`task_condition_sql`), so a list never shows a task its detail page would
refuse.

**Personal circle** of a task: its creator (`owner`), its assignee, and its followers. On a
personal (Private) task the assignee is always the owner, so the circle is the owner and the
followers.

| Level | Standard tasks | Private (personal) tasks |
|---|---|---|
| Requester | Ones they created, requested, are assigned to or follow | Only their personal circle |
| Developer | Tasks with no team or a team they belong to or lead, plus any task they are in the personal circle of or requested | Only their personal circle |
| Manager | All | Only their personal circle |
| Administrator | All | All |

An employee's **My requests** page lists the requests they made and the requests staff shared
with them by adding them as a follower (the same rule, read through `view_filters`).

Private tasks stay private from managers too. They are for a developer's own work ("Review pull
request", "Check server backup"). A personal task cannot be assigned to someone else; the owner
shares it by adding a follower. Its subtasks are private in the same way.

## Who can change a task

| Action | Requester | Developer | Manager |
|---|---|---|---|
| Create a request | yes | yes | yes |
| Edit title, description, type, requested urgency | own request, while it is in Inbox | yes | yes |
| Add or remove followers | no (a follower can read the task, so only staff share it) | yes | yes |
| Status, priority, assignee, project, team, dates, estimate, checklist | no | yes | yes |
| Make a task personal, or show it to the team again | no | own task, not a request and not assigned to someone else | own task, same rule |
| Make it a subtask of another task, or remove the parent | no | yes | yes |
| Workflow actions | see below | see below | see below |
| Archive or restore | no | no | yes |
| Delete | no | no | no (Administrator only, with the task's history; tasks are archived instead) |
| Share through Frappe sharing | no | no | no |

How it is enforced:

- **Field level.** Planning fields (`assigned_to`, `priority`, `due_date`, `project`, `team`,
  `start_date`, `estimated_minutes`, `checklist` and the internal ordering fields) are at permlevel 1
  or 2, which the Requester role may only read.
- **API level.** `update_task` accepts only `title`, `description`, `task_type` and
  `requested_urgency` from a requester and refuses anything else with "You cannot change this
  field". Frappe would otherwise drop such fields silently. A follower change from a requester is
  refused by the controller (any save path: API, Desk, REST); `create_task` drops it.
- **Controller.** Once a request leaves Inbox the requester can no longer edit it. Requested
  urgency and operational priority are separate fields: the requester sets the first, staff the
  second.
- **Private tasks** can be saved only by their owner or assignee, even by staff.

## Workflow actions

Each action in `FlowTaskTask.run_action` checks who runs it and in which status. Anything else
raises "This action is not available for this task".

| Action | Who | When |
|---|---|---|
| Accept (set assignee, priority, due date, project) | staff | Inbox |
| Request information | staff | not Done or Cancelled; a reason is required |
| Reply | requester of the task | Waiting for the requester |
| Mark duplicate | staff | not Done or Cancelled; the original must exist |
| Reject | staff | not Done or Cancelled; a reason is required |
| Complete | staff | not Done or Cancelled |
| Confirm completion | requester of the task | Done, not yet confirmed |
| Request reopening | requester of the task | Done; a reason is required |
| Reopen | staff | Done |
| Withdraw | requester of the task | Inbox, and only if **Requester can cancel** is on in Settings |
| Archive, restore | manager | any |

Staff status changes outside these actions must follow the allowed transitions in
`STAFF_TRANSITIONS`. A requester cannot change the status in any other way. Every change is
recorded in the activity timeline with the old status, the new status, who changed it, when, and
the reason. Reopening keeps the earlier completion in the history.

## Related records

| Record | Read | Write / delete |
|---|---|---|
| Comment | anyone who can read the task | the author (Administrator too) |
| Internal note | staff who can read the task | the author |
| Activity entry | anyone who can read the task; internal entries staff only | Administrator only |
| Time entry | own entries; managers may also read others' | own entries |
| Project | managers all; developers unless visibility is "Members" and they are not owner or member | managers; developers for projects they own or are members of |
| Team | everyone with access | managers |
| Settings | everyone with access reads the fields the app needs | managers |
| Saved view, user preferences | own | own |

Requesters do not see projects. The interface never shows them teams either; the Team record is readable so that names can be displayed.

## Internal notes

Internal notes are a separate DocType (**FlowTask Internal Note**) that the Requester role has no
permission on. They therefore cannot appear in anything a requester receives: task detail
responses, the activity timeline, search, notifications, real-time messages or exports. Covered by
`test_12_employee_cannot_see_internal_notes`.

## Attachments

Files uploaded in FlowTask are private and attached to the task, comment or note they belong to.
Frappe's own File permission then applies: a user may download a file only if they can read the
document it is attached to. Removing an attachment needs write access to that document, or being
the uploader. Covered by `test_13_private_attachment_needs_task_access`.

## Notifications and real-time messages

- Before a notification is created, each recipient is checked with `can_read_task`. Anyone who
  cannot read the task is dropped, as is the user who caused the event.
- Internal-note events go to staff only.
- Real-time messages are sent to each authorized user's own channel and carry only ids (for
  example `{"kind": "task", "task": "FT-00012"}`). The client then re-reads the task through the
  permission-checked API, so a message never carries task content.

Covered by `test_16_notifications_only_for_authorized_users`.

## Reports, search and bulk actions

- **Reports** are staff only (`reports.summary` refuses other users). They count only tasks the
  user can read, and never private tasks.
- **Search** and the command palette use the same list condition as the task list.
- **Bulk actions** are staff only and take at most 200 tasks. Each task is loaded and saved with
  the same checks as a single edit. A task that fails is returned in a `failed` list with its
  reason, so the interface can tell the user which ones did not change.

## Desk: Assign To, comments and sharing

FlowTask is the place to work on tasks, but Desk's standard tools also reach a task
([`desk.py`](flowtask/desk.py)):

- **Assign To** (the Desk sidebar, `frappe.desk.form.assign_to.add` / `add_multiple`, and server
  code that creates an open ToDo for a task): the assignee is saved through the task, so the same
  rules as in FlowTask apply: the user must be able to change the task's assignee (employees cannot),
  the assignee must be an enabled developer or manager (in the task's team), and the change is in the
  history and notified. Frappe alone checks only read access and writes `assigned_to` straight to
  the database.
- **Removing or closing an assignment** (`assign_to.remove`, `close`, `remove_multiple`, overridden
  through `override_whitelisted_methods`): clears the assignee through the task with the same checks,
  and only when the person named is the assignee. Frappe alone clears the field whoever is named.
  Other doctypes are passed on to Frappe unchanged.
- **Comments** from Desk's comment box are refused with a link to the task in FlowTask: they would
  land in Frappe's Comment table, which FlowTask neither shows nor notifies about.
- **Sharing** (Desk's Share button) gives the person read access, as everywhere in Frappe, also to a
  private task. No FlowTask role and not System Manager has the share right on tasks, so only the
  Administrator can share; use followers instead, which FlowTask shows and notifies.
- Assignment Rules (Frappe automation) are not supported on FlowTask Task: FlowTask's default
  assignee does that job, and a rule would run as the user who saved the task.

## Things that bypass permissions

`ignore_permissions=True` appears in two places:

- [`install.py`](flowtask/install.py) creates the roles, the default task types and the settings
  record when the app is installed.
- [`desk.py`](flowtask/desk.py) closes the Desk to-do (ToDo) of an assignment the user has just
  removed, after FlowTask checked that the user may change the task's assignee. This is the same
  save Frappe's own Assign To makes; without it a developer could not close a to-do another
  developer created.

No other request handler uses it.

## Tests

Permission behaviour is covered by the backend suite in
[`flowtask/tests/test_workflow.py`](flowtask/tests/test_workflow.py):

| Test | What it proves |
|---|---|
| `test_11_employee_cannot_see_other_employees_task` | A requester cannot open, list or search another employee's request |
| `test_12_employee_cannot_see_internal_notes` | Internal notes never reach a requester |
| `test_13_private_attachment_needs_task_access` | A private file needs read access to its task |
| `test_14_personal_tasks_stay_private` | Personal tasks are hidden from other developers and managers |
| `test_15_status_changes_are_recorded` | Every status change is logged with who, when and why |
| `test_16_notifications_only_for_authorized_users` | Notifications skip users who cannot read the task |
| `test_18_simultaneous_edits_do_not_overwrite` | A stale save is refused instead of overwriting |

Run them with the command in [DEVELOPMENT.md](DEVELOPMENT.md#backend-tests).
