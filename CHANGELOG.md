# Changelog

All notable changes to FlowTask. Dates are when the version was built.

## Unreleased

- All Tasks opens as the board. The list is one click away and keeps `?layout=list` in the link; a
  view saved as a list still opens as a list.
- The task panel reads work first. On a wide panel (the drawer, now up to 920 px, and the task page)
  the work sits on the left (title, actions, description, lists, comments) and the fields in a column
  on the right. On a narrow panel (phones, small laptops) the main fields are a row of pills under the
  actions and the rest folds under **Details**. Organize fields left empty (start date, estimate,
  project, team, followers, tags) stay out of sight until **N more fields** is pressed; this device
  remembers the choice. Empty checklist, subtask and attachment sections give way to one row of small
  **+ Checklist / + Subtask / + File** buttons. The description sits in a box right under the actions.
- New role **FlowTask Worker** for workers who are given tasks. A worker does their own tasks like
  a developer (accept, statuses, complete, timer, checklist, subtasks) and gives tasks to any
  developer, manager or worker, but sees only their own tasks: given to them, given or written by
  them, followed, personal, and the projects they are a member of. No Inbox, Reports, Teams or
  workspace Settings. A worker's task without an assignee is a request that lands in the Inbox.
  Internal notes show on the tasks a worker does or gave, never where they only asked. The sidebar,
  phone tab bar (My Tasks, Today) and command palette follow the role; the role is created on
  migrate.
- An assigned task belongs to its assignee: only they accept it, change its status, complete and
  reopen it. Whoever gave it (new field **Assigned By**), its author and requester and managers
  plan it (reassign, dates, priority, text) and may cancel it; other developers read and comment
  (no timer on it either).
  Rights are decided on the saved task, so naming yourself the assignee (API, REST, Desk Assign To,
  bulk edit) no longer takes a task over. The panel says whose work it is; list rows, the Inbox
  buttons, the board and the calendar offer only what each person may do. Older tasks learn who
  gave them from their history (patch `backfill_assigned_by`).
- Voice messages: a microphone button in New request, New task and the comment / internal note
  box. Record, stop, listen before sending; the message is attached like a screenshot and plays in
  place on the task and in comments (browser player, with its length). Audio files from a phone or
  Telegram (webm, ogg, opus, m4a, mp3, wav, aac) can be attached too and follow the task's file
  permissions. Recording needs https (or localhost) and stops by itself after 10 minutes.
- Assignee pickers show your own name, not your email, on a fresh Inbox (the Accept dialog and
  New task start with you, and no loaded task carried your card yet).
- History lines: all 30 kinds the server writes are now described and translated. Visibility,
  requester, team, parent task, start date, estimate, description, followers, checklist, tags,
  attachments and department used to show as the raw English kind name in every language.
- Fresh install fixed: `install-app` failed with "Table 'tabFlowTask Follower' doesn't exist" when the
  server listed the DocType folders with FlowTask Task first (Frappe syncs them in directory order).
  The follower and project-member indexes now live in their own DocType's `on_doctype_update`.
  Verified by a clean install on an empty site (install, migrate twice, first task, browser suite).
- Opening a task no longer answers 500 when a new notification for the same user arrives at that
  moment: MariaDB 11.6.2+ (snapshot isolation, on by default) refused the "mark as read" UPDATE with
  error 1020. `mark_read` now takes a fresh snapshot and retries.

## 0.0.2 — 2026-12-21 (release candidate)

Fixes from FLOWTASK_FINAL_AUDIT.md; the full list with root causes and tests is in
FLOWTASK_FIX_TRACKER.md, the result in FLOWTASK_POST_FIX_AUDIT.md.

Release candidate:

- API writes without `modified` no longer lose newer work. Plain fields (status, priority, dates,
  assignee, project, …) stay simple "set" calls. Title, description, checklist and followers need a
  known base: the version the user last opened in FlowTask, or `modified`. Filling a field that is
  still empty needs neither, so older clients keep working. Also on Frappe's REST paths
  (`/api/resource`, `/api/v2/document`, `frappe.client.set_value` / `bulk_update`).
- Desk's Assign To on a FlowTask task goes through the task: FlowTask decides who may assign whom,
  and the change is in the history and notified. Before, anyone who could read a task (an employee
  too) could assign it, and removing an assignment cleared the assignee whoever was named.
  Comments from Desk's comment box are refused with a link to the task in FlowTask, where the
  requester and the team see them.
- Patch `subtasks_follow_parent`: subtasks made by 0.0.1 under a personal task become private
  (their assignee keeps them; the parent's owner and followers follow them) and subtasks left in
  the Inbox move to To Do. Safe to run again; `modified` is kept.
- Task panel: the fields are in one column in three groups (Work, Request, Organize). The start
  date is picked like the due date, the estimate from presets (15 min … 1 day) or in minutes,
  "Urgency" is "Requested urgency" with a hint that the team sets the priority, and every empty
  value reads "+ Choose".
- "Back to the main system": an arrow at the top of the sidebar and an item in the account menu
  lead to Desk, for users who have Desk.
- Browser tests (Playwright, `yarn e2e`): 19 specs with five test users, including the 32-step
  business workflow and phones at 360 and 390 px. See DEVELOPMENT.md.
- The browser tests are type-checked on their own: `yarn typecheck:e2e` (tsconfig.e2e.json;
  `@types/node` 24.19.4 as a dev dependency). `yarn typecheck` still checks the app.
- The browser tests' teardown no longer fails at random. A notification job the tests had queued
  could commit a row for a test user after the teardown had read, and MariaDB refused the delete
  (error 1020); `bench execute` showed only "NameError: name 'flowtask' is not defined". The teardown
  now waits for the site's jobs, retries such a refusal, prints the real error, and also removes the
  test users' contacts, queued e-mail and error logs.
- Uzbek: a deadline in the coming week shows the whole weekday ("Payshanba", not "Pay") in task rows,
  board cards, the task panel and the deadline menu. Calendar column headers keep short names.

- Roles: System Manager no longer counts as a FlowTask manager; give FlowTask Manager explicitly.
- Privacy: subtasks of a personal task are private too; employees cannot set protected fields
  through any save path; realtime events carry no private data.
- Files: progress, Retry for uploads that never reached the server, the server's reason (no Retry)
  for refused files, the rest of the files kept when one fails, image viewer with zoom, arrows,
  download and pinch zoom, thumbnails in comments, deleting a file is in the history.
- Timer: a timer left running over 24 hours stops and asks for the real time; nothing is lost.
- Editing: quick successive saves no longer conflict with each other; real parallel edits are
  still refused; bulk changes report the tasks someone else changed.
- Projects: icon, owner, team and start date in the project form; the owner must be staff.
- Task panel: start date and team for staff; a start date after the due date is refused.
- Controls that did nothing now work: bulk clear of assignee, project and due date, Quick Create
  "Done", "+" in the board's Done column, 1–7 in the status menu, Shift+X, "/" on every page,
  removing a favourite view, filter chips, picking the same file again, paste into the title,
  failed-save feedback, the phone My Tasks count, Take vs Accept…, Enter on a row button.
  Quick Create no longer offers "Cancelled": a new task cannot start cancelled.
- Translations: 656 strings in Uzbek and Russian; gender-neutral Russian actor phrases.
- The tag list asks Frappe for rows with `limit`, not `limit_page_length`, which Frappe 17 removes.
- Checklist items are no longer lost when a list reloads while the task is open: list counts and
  the open task's checklist, subtasks and files are kept in separate fields (`lib/counts.ts`).
- A subtask starts as To Do; before, it landed in the shared Inbox as if an employee had sent it.
- Keyboard: C, J, K, X, / and ? also work on a Russian layout (the physical key counts; the
  slash key, which types "." there, opens search).
- Page titles use the 22 px title size on wider screens (16 px on phones).
- Reports: long labels wrap instead of being cut.
- Start-up: the first screen arrives with the page (boot) and the board loads in one request.
- Employees: My requests also lists the requests a developer shared with them as a follower.
- Header: the user's avatar opens a menu with Settings and Log out.
- Task panel (More actions): Make personal / Show to the team, Make a subtask of… / Remove from
  parent.
- Phones and touch screens: the Mark as done button is always visible (it needed a mouse hover).
- Board: column counts show the real total ("63", not "60+"). The board appears only on All Tasks;
  a link with `?layout=board` on another page no longer shows the whole workspace under its title.
- Today, Overdue and the reports' "today" follow the user's time zone (the site's when the user has
  none).
- Server error text is turned into plain text in an inert document, never in the live page.

## 0.0.1 — 2026-12-20

First version. Built and tested on Frappe Framework 16.60.1.

### Employees

- Send a request with only a title. Description, type, requested urgency and files are optional.
  Files can be dragged in, picked or pasted as a screenshot. Unsent text is kept as a draft.
- My requests: active, waiting for my answer, completed. Search and status filters.
- Comment with files, reply when a developer asks for details, confirm the finished work, or ask
  for it to be reopened with a reason. Withdraw a request still in Inbox, if Settings allow it.

### Developers and managers

- New task dialog takes files too: pick them, drop them in, or paste a screenshot with Ctrl + V.
  They are attached to the task as soon as it is created.
- Inbox: accept (with assignee, priority, due date, project), ask for details, mark duplicate,
  reject with a reason. Quick actions work without opening the task.
- My Tasks grouped by due date, status, priority, project or type. Today with manual order and a
  completed-today section. Upcoming, Overdue, All tasks, personal tasks.
- Task list with inline editing of status, priority, assignee, due date and project; multi-select
  and bulk changes; sorting, filters, grouping, configurable columns; filters kept in the URL;
  saved views; loading in pages of 50.
- Kanban board with drag and drop between and within columns, quick add per column, collapsible
  columns, keyboard move actions. Positions are saved on the server.
- Calendar with month and week views, drag to reschedule, create by picking a day; a day list on
  phones.
- Projects with colour, icon, members, visibility, target date, progress, list and board.
- Task drawer and full page: title, status, priority, assignee, project, requester, dates,
  estimate, description, checklist, subtasks, attachments, comments with mentions, internal notes,
  activity timeline. Direct links such as `/flowtask/task/FT-00001`.
- Time tracking: one running timer per user, kept on the server across reloads; manual entries;
  daily history.
- Reports: open, completed and overdue tasks; by priority, project, developer and department;
  average completion time; tracked time; created versus completed. Periods: today, this week,
  this month, custom.

### Everyone

- Notifications in the app with an unread count, mark as read and mark all as read; optional
  email; per-user preferences. Daily due-soon and overdue reminders.
- Live updates over Frappe's socket.io: comments, status changes and notifications appear
  without a reload.
- Command palette (Ctrl/Cmd + K) and shortcuts: C, /, J/K, X, ?, Escape, Ctrl/Cmd + Enter.
- Light, dark and system themes. Phone layout with bottom navigation and full-screen task view.
- Uzbek (default), English and Russian.

### Under the hood

- Fifteen DocTypes, all prefixed `FlowTask`, so nothing collides with ERPNext Task or Frappe ToDo.
- Roles: FlowTask Requester, FlowTask Developer, FlowTask Manager. Every rule is enforced on the
  server for documents, lists, search, comments, notes, files, notifications and real-time
  messages. See [PERMISSIONS.md](PERMISSIONS.md).
- Saves carry the version the user saw; a stale save is refused instead of overwriting.
- 22 backend tests and 22 frontend tests. On 10,000 tasks and 100 users every measured API call
  took 65 ms or less (server time). See [ARCHITECTURE.md](ARCHITECTURE.md#performance).
- Notification channels can be added by another app through the `flowtask_notification_channels`
  hook (for Telegram or Raven later).
