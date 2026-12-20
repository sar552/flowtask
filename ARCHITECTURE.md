# FlowTask architecture

FlowTask is a standard Frappe app with a Vue single-page frontend. There is no second backend and no
second database: every request goes to whitelisted Frappe methods, and every read goes through
Frappe's permission system.

```
Browser  /flowtask/*  ──►  www/flowtask.html (built SPA) + boot data from www/flowtask.py
   │  fetch /api/method/flowtask.api.*         ▲  socket.io (Frappe realtime, per-user rooms)
   ▼                                           │
Frappe  ──  flowtask.api.*  ──  DocTypes + permissions.py  ──  MariaDB
            notify.py  ──►  Notification Log / email / hook channels
            reminders.py (scheduler, daily 08:00)
```

## Directory layout

```
flowtask/                         app repository
├── package.json                  lets bench install and build frontend/
├── frontend/                     Vue 3 + TypeScript + Vite + Tailwind CSS 4
│   ├── src/
│   │   ├── router.ts             routes under /flowtask (history mode)
│   │   ├── views/                one file per page (lists, Today, calendar, reports, settings, task page)
│   │   ├── components/layout/    shell, sidebar, header, mobile nav, command palette, notifications
│   │   ├── components/task/      list, row, board, drawer, pickers, composer, timeline, checklist
│   │   ├── components/ui/        buttons, popover, menu, dialog, avatar, empty state
│   │   ├── stores/               Pinia: tasks (normalized cache), session, counts, timer, projects, ui
│   │   ├── lib/                  api client, i18n, dates, realtime, shortcuts, rich text
│   │   ├── styles/main.css       design tokens (CSS variables) for light and dark
│   │   └── __tests__/            Vitest unit and component tests
│   ├── e2e/                      Playwright browser tests (playwright.config.ts, tsconfig.e2e.json; see DEVELOPMENT.md)
│   └── scripts/copy-entry.mjs    writes the built index.html to flowtask/www/flowtask.html
└── flowtask/                     Python package
    ├── hooks.py                  routes, app switcher entry, permission hooks, scheduler
    ├── install.py                roles and default task types (no demo data)
    ├── permissions.py            access levels, row conditions, has_permission hooks
    ├── freshness.py              writes without `modified`: which fields need a known base
    ├── desk.py                   Desk's Assign To and comments on tasks follow FlowTask's rules
    ├── patches/                  data patches (patches.txt); safe to run again
    ├── notify.py                 notifications and real-time broadcasts
    ├── reminders.py              due-soon and overdue reminders
    ├── api/                      tasks, comments, time, reports, workspace, account
    ├── flowtask/doctype/         15 DocTypes (below)
    ├── locale/                   main.pot, uz.po, ru.po
    ├── www/flowtask.py           page context: boot data and translations
    └── tests/                    run.py (backend suite in a rollback sandbox), e2e_fixture.py (browser test users), benchmark.py
```

## Data model

| DocType | Kind | Purpose |
|---|---|---|
| **FlowTask Task** | `FT-#####` | The task or request. Title, description, type, status, priority (internal), requested urgency (from the employee), requester, department, assignee, project, team, start and due dates, estimate, actual minutes, parent task, duplicate of, visibility (Standard or Private), archive flag, ordering fields, completion and confirmation times |
| FlowTask Checklist Item | child of Task | Checklist rows: title, done, done by, done on |
| FlowTask Follower | child of Task | Users who follow a task and may read it |
| FlowTask Comment | linked to Task | Public conversation between requester and staff; mentions; edit time |
| FlowTask Internal Note | linked to Task | Staff-only notes; a separate table so they can never leak through comment queries |
| FlowTask Activity | linked to Task | Timeline: created, status (from, to, reason), assignment, priority, due date, completion, reopening |
| FlowTask Time Entry | linked to Task | Timer or manual entry; at most one running entry per user |
| **FlowTask Project** | `FTP-####` | Name, icon, colour, owner, team, visibility, dates, archive flag |
| FlowTask Project Member | child of Project | Project members |
| **FlowTask Team** | by name | Lead, default assignee, members |
| FlowTask Team Member | child of Team | Team members |
| FlowTask Task Type | by name | Configurable types: icon, colour, order, personal, requester may pick |
| FlowTask Saved View | per user | A named filter, sort and layout |
| FlowTask User Preferences | one per user | Theme, language, sidebar state, notification switches, favourite projects, columns |
| FlowTask Settings | single | Workspace name, default language, default team, default assignee, email switch, reminder days, whether requesters may withdraw |

Relationships: a Task links to one Project, one Team, one Task Type, a parent Task, and Users
(requester, assignee); Comments, Notes, Activities and Time Entries point at a Task. Frappe's own
records are reused where they fit: **File** for attachments (private, attached to the task),
**Tag Link** for tags, **Notification Log** for in-app notifications, and the standard `owner`,
`creation` and `modified` fields.

Some Frappe features have a FlowTask counterpart instead: followers (not Document Follow), the
`assigned_to` field (not Desk "Assign To" / ToDo), FlowTask Comment and Internal Note (not the
core Comment), FlowTask Activity (not Version) and the notification switches in Settings (not
Notification Settings). The core records cannot keep internal notes away from employees or limit
who is told about a task. The other side: an "Assign To" or a comment added on the Desk form of a
FlowTask Task is stored by Frappe but not shown in FlowTask; use the FlowTask screens.

Status workflow, enforced in `FlowTaskTask.validate` (staff) and in the action API (requesters):

```
Inbox → To Do, In Progress, Waiting, In Review, Done, Cancelled
To Do ↔ In Progress ↔ Waiting ↔ In Review → Done
Done → To Do, In Progress, In Review      (reopen; completion history is kept in Activity)
Cancelled → Inbox, To Do                  (restore)
```

Requesters do not set statuses; they use actions: confirm, ask to reopen, reply (a comment on a task
that waits for them moves it back to work), and withdraw while it is still in the Inbox if Settings
allow it.

Indexes: status, requested_by, assigned_to, due_date, project, team, parent_task, archived on Task,
plus Frappe's own on `modified` and `creation`. Sorting by priority and due date uses two stored
helper columns (`priority_rank`, `due_sort`) so lists sort in SQL.

## API

All methods are `@frappe.whitelist()` and live in `flowtask/api/`:

| Module | Methods |
|---|---|
| tasks | `list_tasks` (views, filters, search, sort, paging), `get_task`, `create_task`, `update_task` (with a `modified` check), `task_action`, `bulk_update`, `move_task` (board), `reorder_day`, `search`, `calendar`, `counts`, `set_tags`, `remove_attachment`, `requests_waiting` |
| comments | `add_comment`, `edit_comment`, `timeline` (comments, notes for staff, activity), `activity_feed` |
| time | `get_timer`, `start_timer`, `stop_timer`, `add_entry`, `delete_entry`, `entries` |
| reports | `summary` (date range; open, completed, overdue, by priority, project, developer, department, created vs completed, average completion time, tracked time) |
| workspace | projects, teams, task types, settings, people picker |
| account | preferences, notifications (list, unread count, mark read), saved views |

Lists are paged on the server (50 rows, up to 200) and never load all tasks. `tasks.board` returns
60 cards per column and the column's real `total` (one extra COUNT only for a column that has more).
Date views use `permissions.user_today()`: the user's own time zone, the site's when they have none. Every list query runs
through `frappe.get_list`, so the permission conditions in `permissions.py` apply to it.

Concurrent edits: `update_task`, `task_action` and `move_task` take the `modified` timestamp the
browser last saw; if the task changed in between, the call fails with a conflict message and the
browser reloads the task instead of overwriting the other change. `bulk_update` takes one
timestamp per task: a task changed by someone else is reported and skipped, the others save.
`set_tags` sends only the tags added and removed, so two people tagging at once both keep theirs.
`reorder_day` writes only the developer's own Today order (`day_order`, without touching
`modified`), so it cannot overwrite anyone's edit. Project and team saves send `modified` too.
Rapid saves from one browser wait for each other (`tasks` store), so a user never conflicts with
their own previous save.

Writes without `modified` (API clients, `/api/resource`, `/api/v2/document`,
`frappe.client.set_value` / `bulk_update`) are handled in [`freshness.py`](flowtask/freshness.py):
plain fields stay simple "set" calls; title, description, checklist and followers need a known base,
either `modified` or the version this user last read through FlowTask (`get_task` records a
fingerprint of those fields in Redis for 7 days). A change to such a field that the user has not
seen is refused with the same conflict as above. Filling a field that is still empty needs no base.

Desk's Assign To and comment box are routed through FlowTask in [`desk.py`](flowtask/desk.py)
(see PERMISSIONS.md, "Desk").

## Frontend

- **Boot.** `www/flowtask.py` renders the page with the user, access level, language, settings and
  the FlowTask translations for that language, plus `boot.start` (`first_screen()`): counts, saved views,
  unread notifications and, for staff, projects and the running timer, so the first screen draws
  without extra requests; a part that fails is left out and the app asks for it the usual way. The board
  loads all its columns in one `tasks.board` call.
- **Uploads.** `lib/useUploads.ts` uploads files one by one with progress. A file that never
  reached the server is `failed` and offers Retry; a file the server refused (403/413/415/417) is
  `rejected` and shows the server's reason without Retry. A request or task is created once; Retry
  only re-sends the file. `components/ui/ImageViewer.vue` shows images full screen (zoom, arrows,
  download, Escape, pinch zoom).
- **Routing.** History-mode routes under `/flowtask`; `website_route_rules` sends every sub-path to
  the same page, so refresh and direct links work (`/flowtask/task/FT-00001`). Each page is a
  separate chunk.
- **State.** One normalized task cache (`stores/tasks.ts`) feeds lists, board, calendar and drawer.
  Edits are optimistic and roll back with an error toast when the server refuses. Saves of one task
  from one browser are queued, so the second save carries the first one's new `modified`.
- **Design system.** CSS variables for both themes in `styles/main.css`, mapped into Tailwind's
  theme; small reusable components in `components/ui`. Inter is bundled locally.
- **Accessibility.** Visible focus rings, keyboard shortcuts that stay off while typing, Escape
  closes dialogs and drawer, `prefers-reduced-motion` honoured, labelled icon buttons.
- **Server messages.** `lib/api.ts` turns a server message into plain text with `DOMParser` (an
  inert document), so markup in an error never runs in the page.
- **Board placement.** Only All Tasks offers the board; other list pages ignore `?layout=board`.
- **frappe-ui is not used.** The app needs its own look and Tailwind 4; frappe-ui brings its own
  design tokens and component styles. The few primitives FlowTask needs (popover, menu, dialog)
  are written in `components/ui`.

## Notifications and real-time

`notify(task, event, recipients)` is the single entry point. It drops the actor (no notification
for your own action), drops users who may not read the task, applies each user's preferences,
writes the subject in the recipient's language, and hands the message to every channel:

- in-app: Frappe **Notification Log**, created after the transaction commits;
- email: only when enabled in Settings and in the user's preferences;
- more channels: any app can add `flowtask_notification_channels = ["dotted.path"]` to its hooks;
  the function receives `(user, task, event, subject, actor, lang)`. Raven or Telegram fit here
  without changes to FlowTask.

Real-time updates use Frappe's socket.io server. `broadcast()` sends a small message (task name
and kind of change, no task data) to each permitted user's own room after commit; the browser then
re-reads the task through the API, which applies permissions again. Internal-note events go only
to staff.

`reminders.send_due_reminders` runs daily at 08:00 through the scheduler. Each open, assigned
task gets at most one due-soon reminder and one overdue reminder (`due_soon_notified`,
`overdue_notified`); moving the due date or reopening the task clears the mark, so the reminder
comes again for the new date. `reminders.send_pending_requests` runs every 5 minutes and announces
an employee's request whose browser closed before its files finished uploading.

## Translations

Every user-facing string goes through `__()` in the frontend and `_()` in Python. Catalogues are
`flowtask/locale/uz.po` and `ru.po` (English is the source); `bench build` or
`bench compile-po-to-mo --app flowtask` compiles them. `yarn i18n:check` in `frontend/` lists
strings that still lack a translation (see [DEVELOPMENT.md](DEVELOPMENT.md#translations)). Uzbek is the default; month and weekday
names are FlowTask's own because browsers ship no Uzbek names.

## Performance

Measured on a development bench (Frappe 16.60.1, MariaDB, one laptop) with
`flowtask/tests/benchmark.py`: 10,000 tasks and 100 users inserted in one transaction, each call
timed 5 times inside one Python process (no HTTP overhead), median in milliseconds, then rolled back.

| Call | Administrator | Manager | Developer | Requester |
|---|---:|---:|---:|---:|
| All tasks, first page (50) | 8 | 10 | 10 | 21 |
| All tasks, page 20 | 11 | 14 | 14 | 22 |
| My tasks | 11 | 11 | 15 | n/a |
| My requests (employee home) | 6 | 1 | 9 | 9 |
| Inbox | 12 | 11 | 9 | n/a |
| Today | 7 | 13 | 8 | n/a |
| Overdue | 16 | 27 | 15 | n/a |
| Filter: high priority, open | 9 | 12 | 9 | 22 |
| List search "hisobot" | 9 | 15 | 11 | 27 |
| Quick search (palette) | 2 | 5 | 3 | 10 |
| Sidebar counters | 11 | 26 | 18 | 7 |
| Calendar month | 42 | 58 | 45 | n/a |
| Task detail | 4 | 6 | 5 | n/a |
| Reports, this month | 46 | 65 | 52 | n/a |

The production frontend bundle is about 300 kB of JavaScript (100 kB gzipped) for the shell; other
pages load as separate chunks. These numbers do not include network time or the web server; a real
deployment will add both.
