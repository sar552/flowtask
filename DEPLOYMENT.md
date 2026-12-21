# Deploying FlowTask

How to put FlowTask on a production bench, keep it updated, back it up and remove it. First-time
installation commands are in [INSTALLATION.md](INSTALLATION.md); this file covers running it.

**Always back up the site before installing, updating or removing FlowTask.**

## What has to be running

| Process | Why FlowTask needs it |
|---|---|
| Web server (gunicorn) | The `/flowtask` page and its API |
| Redis cache and queue | Sessions, caches, background jobs |
| Background workers | In-app notifications are created in a background job; emails are sent from the queue |
| Socket.io server | Live updates: new comments, status changes and notifications appear without a reload |
| Scheduler | Due-soon and overdue reminders (checked daily at 08:00 in the site's time zone, one of each per task and due date), and announcing requests left half-uploaded (every 5 minutes) |

A standard production bench (`bench setup production`) runs all of these under supervisor. Check
the scheduler with:

```bash
bench --site <site> scheduler status      # must say "enabled"
bench --site <site> enable-scheduler      # if it does not
```

Without workers no notifications appear. Without the socket.io server the app still works, but
users see "Live updates paused. Reconnecting…" and must reload to see other people's changes. Without the
scheduler no reminders are sent.

No nginx changes are needed. `/flowtask` and every route under it are served by Frappe's website
router, and the built assets are served from `sites/assets` like any other app's.

Voice messages need the site on https: browsers give the microphone only to secure pages (and to
`localhost`). On plain http the microphone button explains this instead of recording. Do not send a
`Permissions-Policy` header that blocks `microphone` for the site.

## First deployment

```bash
cd ~/frappe-bench
bench --site <site> backup --with-files
bench get-app https://github.com/sar552/flowtask.git
bench --site <site> install-app flowtask
bench build --app flowtask
bench restart                             # or: sudo supervisorctl restart all
bench --site <site> clear-cache
```

Then:

1. Give people a role: **FlowTask Requester** for employees, **FlowTask Worker** for workers who
   are given tasks (they see only their own), **FlowTask Developer** for the people who do the
   work, **FlowTask Manager** for whoever plans and configures it. Migrate creates the Worker role.
2. As a manager, open **Settings** in FlowTask and set the **default assignee**. New requests
   notify that person. If the request belongs to a team, the team's own default assignee comes
   first, then this setting, then the team's members. Without any of these, every user with the
   FlowTask Developer or Manager role is notified.
3. For email notifications, the site needs a working outgoing Email Account. Then turn on
   **Email notifications** in Settings. Each user can still switch emails off for themselves.
4. Open `https://<your-site>/flowtask` and send a test request as an employee. Check that the
   developer gets the notification. Delete the test task afterwards from Desk as Administrator
   (only Administrator may delete a task; its comments, notes, time and files go with it).

FlowTask never adds demo tasks, projects or users to a site.

## Updating

```bash
cd ~/frappe-bench
bench --site <site> backup --with-files
cd apps/flowtask && git pull && cd ../..
bench --site <site> migrate               # applies DocType changes and patches
bench build --app flowtask                # rebuilds the frontend and translations
bench restart
bench --site <site> clear-cache
```

Read [CHANGELOG.md](CHANGELOG.md) before updating. Users with FlowTask open get the new frontend on
their next page load.

### 0.0.1 → 0.0.2

- **Roles:** System Manager no longer counts as a FlowTask manager. Before updating, give
  **FlowTask Manager** to the people who manage FlowTask; afterwards a plain System Manager sees no
  tasks.
- `migrate` runs the patch `subtasks_follow_parent`: subtasks of personal tasks become private and
  subtasks left in the Inbox move to To Do. It changes no `modified` and is safe to run again.
- Desk's Assign To on FlowTask tasks now follows FlowTask's rules, and Desk's comment box on a task
  points to FlowTask. Do not add Assignment Rules for FlowTask Task.
- The browser tests (`frontend/e2e`, Playwright) are for development sites only. `bench setup
  requirements` installs the `@playwright/test` package with the other build tools, but no browser,
  and nothing on the server runs it.

### Rolling back an update

If an update goes wrong:

1. Check out the previous version: `cd apps/flowtask && git checkout <previous-commit>`.
2. Rebuild and restart: `bench build --app flowtask && bench restart`.
3. If the update changed the database (new fields, patches), code alone does not undo it. Restore
   the backup taken before the update (below).

## Backup and recovery

FlowTask data lives in the site database. Attachments are **private files** in
`sites/<site>/private/files`. A backup without files loses every attachment.

```bash
bench --site <site> backup --with-files
```

This writes the database dump and two file archives to `sites/<site>/private/backups/`. Copy them
off the server. Frappe's automatic backups (System Settings → Backups) cover FlowTask too.

To restore:

```bash
bench --site <site> restore sites/<site>/private/backups/<stamp>-database.sql.gz \
  --with-public-files sites/<site>/private/backups/<stamp>-files.tar \
  --with-private-files sites/<site>/private/backups/<stamp>-private-files.tar
bench --site <site> migrate
bench restart
```

Restoring replaces the whole site: every app's data goes back to the moment of the backup, not
just FlowTask's.

## Uninstalling

```bash
bench --site <site> backup --with-files
bench --site <site> uninstall-app flowtask
bench remove-app flowtask                 # only if no other site on the bench uses it
```

`uninstall-app` drops every FlowTask table and the notification log entries that point at FlowTask
tasks. Attached files stay in the File list without a parent document. The three FlowTask roles stay
until you delete them. This cannot be undone without the backup. See
[INSTALLATION.md](INSTALLATION.md#uninstall).

## Production checklist

- [ ] Site backed up with files, and the backup copied off the server
- [ ] `bench build --app flowtask` ran on this server (build output is not in git)
- [ ] `bench --site <site> migrate` ran after the last update
- [ ] Workers, socket.io and the scheduler are running
- [ ] Roles given (FlowTask Manager explicitly; System Manager alone gives no access); a default
      assignee or team set in Settings
- [ ] No Assignment Rule on FlowTask Task
- [ ] One test request sent and received, then deleted
- [ ] Outgoing email works, if email notifications are on
- [ ] The site is on https, so the voice message button can use the microphone
