# Developing FlowTask

How to run the frontend with hot reload, build it, test both halves, keep the translations complete
and measure performance. For where things live, see [ARCHITECTURE.md](ARCHITECTURE.md).

Use a development site that holds no real data. Several commands below create test users and tasks;
they roll everything back, but a development site keeps a mistake from reaching anyone.

## Requirements

- A bench with Frappe v16 and FlowTask installed on a development site (see
  [INSTALLATION.md](INSTALLATION.md)).
- Node.js 20.19+ or 22.12+ and Yarn 1.22.
- `bench start` running, or at least the web server on port 8000, Redis and the socket.io server.

## Frontend

The frontend is a Vue 3 + TypeScript app in `frontend/`. Install its packages once:

```bash
cd ~/frappe-bench/apps/flowtask
yarn install          # the root package.json runs `yarn install` in frontend/ as well
```

### Dev server with hot reload

```bash
cd ~/frappe-bench/apps/flowtask/frontend
yarn dev
```

Open http://localhost:8080. Vite forwards `/api`, `/assets`, `/files`, `/private`, `/login` and
`/socket.io` to the bench on http://127.0.0.1:8000, so you use your normal Frappe login. On the dev
server the page asks `flowtask.www.flowtask.get_boot_api` for its start-up data. The real page at
`/flowtask` embeds that data in the HTML instead.

If your bench serves on another port, change `bench` at the top of `frontend/vite.config.ts`.

### Production build

```bash
cd ~/frappe-bench
bench build --app flowtask
```

This runs `yarn build` in the app root, which:

1. builds `frontend/` into `flowtask/public/frontend/` (served at `/assets/flowtask/frontend/`);
2. copies the built `index.html` to `flowtask/www/flowtask.html`, the page Frappe serves at
   `/flowtask` and every route under it;
3. compiles the translation catalogues (`bench build` does this for every app it builds).

Both build outputs are git-ignored. Every server that runs FlowTask builds them itself.

To build only the frontend while working on it: `cd frontend && yarn build`.

### Checks

```bash
cd ~/frappe-bench/apps/flowtask/frontend
yarn typecheck        # vue-tsc, no emit: the app (src/)
yarn typecheck:e2e    # tsc, no emit: the Playwright specs (e2e/, playwright.config.ts; tsconfig.e2e.json)
yarn test             # vitest (247 tests in 42 files): rendering, dates, status moves, roles, shortcuts, uploads, board, calendar, a11y
yarn i18n:check       # every __() and _() string has an Uzbek and a Russian translation; strings passed
                      # to __() through a variable are listed in RUNTIME in scripts/missing-translations.mjs
```

Run all three before you commit.

## Backend tests

```bash
cd ~/frappe-bench/sites
../env/bin/python ../apps/flowtask/flowtask/tests/run.py <site> [pattern]
```

`pattern` keeps only tests whose id contains it, e.g. `TestPrivacy` or `test_fixes`; several can be
joined with `|`.

The runner does not change the site's configuration, so it works on a site without
`allow_tests`. It runs inside `flowtask/tests/sandbox.py`: one transaction, any commit raises, and
everything is rolled back at the end. Frappe keeps Error Log outside the transaction (MyISAM), so
the sandbox records the Error Log rows this process writes and deletes them afterwards. The
scheduler jobs commit after each task outside test mode, so call them only inside the sandbox.
Expected output ends with `OK` (151 tests at 0.0.2):

```
Ran 151 tests in …s

OK
error log: removed the … row(s) this run wrote
```

- `flowtask/tests/test_workflow.py`: the 20 scenarios of the project brief (an employee creates a
  request, a developer accepts, asks a question, completes it, the employee confirms or asks to
  reopen it, privacy of personal tasks, internal notes, attachments and notifications, conflicts,
  board positions, direct links).
- `flowtask/tests/test_fixes.py`: one regression test or more for every defect in
  FLOWTASK_FINAL_AUDIT.md (privacy, files, timer, lists, notifications, reminders, projects).

Use the helpers there (`as_user`, `make_user`, the users at `test.flowtask.invalid` and
`fix.flowtask.invalid`) rather than real accounts.

## Browser tests (Playwright)

Real browser sessions of five test users against a running site: the 32-step business workflow
(an employee reports a bug with a screenshot, PDF and Excel file; a developer accepts, plans, asks,
tracks time, completes; the employee asks to reopen and confirms; a manager reviews), the
employee's three-action request, attachments (paste, pick, drop, blocked types, picture viewer,
comment thumbnails, private file access), voice messages (recorded with Chrome's fake microphone,
heard by the developer, a voice comment back, refused to another employee), roles and privacy, the
board and Today drag and drop,
Desk's Assign To and comments, writes without `modified`, the task panel, and phones at 360 and
390 px.

```bash
cd ~/frappe-bench/apps/flowtask/frontend
FLOWTASK_E2E_SITE=<site> yarn e2e                     # all specs, about 1.5 minutes
FLOWTASK_E2E_SITE=<site> yarn e2e business-flow       # one spec
FLOWTASK_E2E_SITE=<site> yarn e2e --project=mobile    # phones only
```

Requirements:

- A development site, served (`bench start` or `bench serve`) and built (`yarn build`): the tests
  use the built app, not the Vite dev server.
- The site must allow test data and mute email. The setup refuses to run otherwise:
  `bench --site <site> set-config developer_mode 1` (or `allow_tests 1`) and
  `bench --site <site> set-config mute_emails 1`. Never point it at a production site.
- Google Chrome installed (the default). Without it: `npx playwright install chromium` and run with
  `FLOWTASK_E2E_CHANNEL=` (empty).

What a run does to the site: the global setup (`flowtask/tests/e2e_fixture.py`, through
`bench execute`) creates five users at `e2e.flowtask.invalid` with random passwords (written to
`e2e/.state/users.json`, which git ignores, readable only by you) and points FlowTask Settings'
default assignee at the test developer, so no real person is assigned or notified. The teardown
deletes those users and everything they created (tasks, files, comments, notes, activity, time
entries, projects, saved views, notifications, sessions; also the contacts Frappe made for them,
the e-mail queued for them, never sent, and errors logged while they were signed in) and restores the
settings. Nothing else is touched; real tasks and users are never read or changed.

Before deleting, the teardown waits (up to a minute) for the site's background jobs: the tests queue
notifications, and a job that commits a row for a test user after the teardown has read makes MariaDB
refuse the delete (error 1020, "Record has changed since last read"). Such a refusal is retried on a
fresh transaction. When setup or teardown fails, the real traceback is printed and the command exits
with status 1; `bench execute` on its own would show only "NameError: name 'flowtask' is not defined".

Environment variables:

| Variable | Default | Use |
|---|---|---|
| `FLOWTASK_E2E_SITE` | — (required) | site name for `bench --site` |
| `FLOWTASK_E2E_BASE_URL` | `http://localhost:8000` | where the site is served |
| `FLOWTASK_E2E_CHANNEL` | `chrome` | browser channel; empty uses Playwright's Chromium |
| `FRAPPE_BENCH_PATH` | four levels above `e2e/` | the bench directory |
| `FRAPPE_BENCH_CMD` | `bench` | the bench command |
| `FLOWTASK_E2E_KEEP` | unset | `1` keeps the test users and data after the run, for debugging |
| `FLOWTASK_E2E_SHOTS` | unset | a directory that also receives the specs' screenshots |

Results: `e2e/.results/` (screenshots, traces of failed tests: `npx playwright show-trace …`) and
the HTML report in `e2e/.report/` (`npx playwright show-report e2e/.report`). Both are ignored by
git. `yarn typecheck:e2e` type-checks the specs.

Chrome runs with `--use-fake-device-for-media-stream --use-fake-ui-for-media-stream` and the
microphone permission (see `playwright.config.ts`): the voice tests record a steady tone without a
prompt. Playwright's own Chromium understands the same flags.

## Translations

English is the source language. Uzbek (`uz`, the default) and Russian (`ru`) live in
`flowtask/locale/uz.po` and `ru.po`.

1. Wrap every user-facing string: `__('New Task')` in Vue and TypeScript, `_("New Task")` in
   Python. Use `{0}`, `{1}` for values: `__('{0} tasks', n)`.
2. Run `yarn i18n:check` in `frontend/`. It lists every string that has no translation yet.
3. Add each one to both `.po` files:

   ```
   msgid "New Task"
   msgstr "Yangi vazifa"
   ```

4. Compile and reload:

   ```bash
   cd ~/frappe-bench
   bench compile-po-to-mo --app flowtask --force
   bench --site <site> clear-cache
   ```

Strings picked at run time (`__(cfg.title)` over a table of labels) cannot be found by the checker.
Add their English text to the `.po` files by hand. DocType labels and Select options are translated
by Frappe from the same files.

Write Uzbek the way people in the office speak it: "Vazifalarim", "Muddati o'tgan", not literal
word-for-word translations. Month and weekday names come from `frontend/src/lib/dates.ts`, because
browsers ship no Uzbek names.

## Performance benchmark

```bash
cd ~/frappe-bench/sites
../env/bin/python ../apps/flowtask/flowtask/tests/benchmark.py <site> [tasks] [users]
```

By default it inserts 10,000 tasks and 100 users (2 managers, 8 developers, 90 requesters), times
the main API calls for each role (median of 5 calls, in milliseconds) and rolls everything back. A
commit raises, so the site is left as it was. The numbers measure server time inside one Python
process. They leave out the network and the browser. The last measured results are in
[ARCHITECTURE.md](ARCHITECTURE.md#performance).

## Conventions

- **Permissions are checked on the server.** Each new endpoint calls `_require_access()` or
  `_require_staff()`, loads documents through the permission-checked helpers in `api/tasks.py`,
  and reads FlowTask records with `frappe.get_list`, which applies the list permission rule.
  Do not add `ignore_permissions=True` to request handlers. See [PERMISSIONS.md](PERMISSIONS.md).
- **Real-time messages carry ids only.** Use `notify.broadcast()`; the client re-reads the task
  through the API.
- **Notifications go through `notify.notify()`.** It drops users who cannot read the task and the
  user who acted. New channels (Telegram, Raven) are added with the `flowtask_notification_channels`
  hook. See [ARCHITECTURE.md](ARCHITECTURE.md#notifications-and-real-time).
- **Colours, spacing and type** come from the CSS variables in `frontend/src/styles/main.css`.
  Do not hard-code colours in components. Check light and dark mode, and widths 360, 768 and 1440 px.
- **Status changes** go through `run_action` or the allowed transitions in the task controller, so
  the activity timeline stays complete.
