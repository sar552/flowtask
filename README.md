# FlowTask

An internal task and request tracker for Frappe Framework v16.

Employees submit requests (bugs, feature requests, support questions) in a few seconds and follow
their progress. Developers triage an inbox, plan their day, and work through a list, board or
calendar. Managers see workload and reports. The app lives at **`/flowtask`** as a standalone
Vue 3 single-page app; Frappe provides the users, permissions, files, notifications, background
jobs and real-time events.

- **Supported:** Frappe Framework v16 (built and tested on 16.60.1). ERPNext is not required.
- **Languages:** Uzbek (Latin, default), English, Russian.
- **Licence:** MIT.

## What it does

| For employees (FlowTask Requester) | For developers and managers |
|---|---|
| New request with only a title; optional description, type, urgency, files (drag, drop or paste a screenshot), voice message | Inbox with accept, assign, ask for details, mark duplicate, reject |
| My requests: waiting for my answer, then Active / Completed / All tabs with search | My Tasks grouped by due date (or status, priority, project, type), Today with manual order, Upcoming, Overdue, Personal tasks |
| Comments with files, confirm the work, ask to reopen | List with inline editing, multi-select and bulk changes, saved views, configurable columns |
| Notifications in the app (and by email if enabled) | Kanban board with drag and drop, calendar (month and week), projects, internal notes, time tracking, reports |

Common to everyone: a task drawer that keeps the list in place, direct links (`/flowtask/task/FT-00001`),
a command palette (Ctrl/Cmd + K), keyboard shortcuts (C, / on every page, J/K, X, Shift+X, 1–7 in the
status menu, ?), light and dark themes, and a phone layout with bottom navigation. Projects have an
icon, colour, owner, team, start and target dates and members; the task panel shows the due date,
and for staff also the start date and team. The header avatar opens Settings and Log out; a
developer can make an own task personal (or show it to the team again) and move a task under
another one from the panel's More actions menu.

## Documentation

| File | Contents |
|---|---|
| [INSTALLATION.md](INSTALLATION.md) | Requirements, install commands, roles, the first developer |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Data model, API, frontend, notifications, real-time, measured performance |
| [PERMISSIONS.md](PERMISSIONS.md) | What each role may see and do, and where the server enforces it |
| [DEVELOPMENT.md](DEVELOPMENT.md) | Dev server, builds, tests, translations, benchmark |
| [DEPLOYMENT.md](DEPLOYMENT.md) | Production build, backups, upgrades, background jobs, uninstalling |
| [CHANGELOG.md](CHANGELOG.md) | Release notes |
| [QOLLANMA.md](QOLLANMA.md) | Short user guide in Uzbek for employees and developers |

## Quick start

```bash
cd ~/frappe-bench
bench get-app https://github.com/sar552/flowtask.git
bench --site <site> backup
bench --site <site> install-app flowtask
bench build --app flowtask
```

Then give users one of the three FlowTask roles (see [INSTALLATION.md](INSTALLATION.md)) and open
`https://<site>/flowtask`.
