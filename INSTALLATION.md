# Installing FlowTask

## Requirements

| | Version |
|---|---|
| Frappe Framework | v16 (tested on 16.60.1) |
| Python | 3.14 (what Frappe v16 uses) |
| Node.js | 20.19+ or 22.12+ (what Vite 8 needs; built with 24.x) |
| Yarn | 1.22 |
| MariaDB, Redis | whatever the bench already runs |

ERPNext, HRMS and other apps are not needed. FlowTask adds no Python packages. Its frontend
packages (Vue 3, Vue Router, Pinia, Tailwind CSS 4, Vite 8, Lucide icons, socket.io client,
SortableJS, Inter font) are bundled at build time; nothing is loaded from a CDN.

## Install

```bash
cd ~/frappe-bench
bench get-app https://github.com/sar552/flowtask.git   # runs `yarn install`, which installs frontend/
                                                        # (needs the commit that stops tracking frontend/node_modules)
bench --site <site> backup                              # always, before installing into a site
bench --site <site> install-app flowtask
bench build --app flowtask                              # builds frontend/ into flowtask/public/frontend
bench --site <site> clear-cache
```

`install-app` creates the three roles and seven default task types. It never inserts tasks,
projects or users.

If `bench build` was skipped, `/flowtask` answers 404: the page `flowtask/www/flowtask.html` is
written by the frontend build.

## Give people access

Nobody sees FlowTask until they have a role. Assign one of these in Desk (**User → Roles**):

| Role | Who | Desk access |
|---|---|---|
| **FlowTask Requester** | Every employee who sends requests | Not needed (works for website users too) |
| **FlowTask Worker** | Workers who are given tasks; they see only their own tasks | Yes |
| **FlowTask Developer** | People who do the work | Yes |
| **FlowTask Manager** | Leads who assign work, manage teams and settings | Yes |

**System Manager** alone gives no FlowTask access: give **FlowTask Manager** explicitly to the
people who should plan and configure. Administrator always has full access. See
[PERMISSIONS.md](PERMISSIONS.md).

FlowTask appears in Frappe's app switcher (`/apps`) for anyone with one of these roles.

## The first developer

A new request has to reach someone. In FlowTask open **Sozlamalar → Ish maydoni** (Settings →
Workspace) as a manager and set:

- **Default assignee**: the developer who hears about every new request (today: the one developer).
- **Default team** (optional): new requests join this team.
- **Email notifications**: off by default; in-app notifications always work.
- **Due soon days**: how many days before the due date the reminder goes out (default 1).

Who is notified about a new request, in order: the team's default assignee, the workspace default
assignee, the team's members and lead, and only if none of those exist, everyone holding a
FlowTask Developer or Manager role. Plain System Managers are never paged by this fallback.

When more developers join, create teams under **Sozlamalar → Jamoalar**, each with its own lead
and default assignee.

## Check the install

```bash
bench --site <site> list-apps                 # flowtask is listed
bench --site <site> execute frappe.get_all --kwargs '{"doctype": "FlowTask Task Type", "pluck": "name"}'
```

Open `/flowtask` as a user with a FlowTask role. A requester lands on **So'rovlarim** (My
requests); a developer lands on **Kiruvchi** (Inbox).

## Uninstall

```bash
bench --site <site> backup
bench --site <site> uninstall-app flowtask
```

This drops every FlowTask table (tasks, comments, notes, time entries, projects, teams) and the
Notification Log rows that point at FlowTask tasks. Files attached to tasks stay in the File list
as orphans. The three roles stay; delete them in Desk if nobody needs them. Take a backup first:
uninstalling cannot be undone.
