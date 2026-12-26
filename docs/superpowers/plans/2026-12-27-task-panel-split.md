# Task panel split Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** the task panel reads work-first: two columns when wide, empty fields and empty lists out of the way.
**Architecture:** placement only, in `TaskDetail.vue`; one DOM, arranged by CSS container queries (two columns at
`@3xl`, one ordered column below it via `display: contents` + `order`). Child lists expose small methods.
**Tech Stack:** Vue 3, Tailwind 4 (container queries), Vitest + jsdom, Playwright for the browser check.
**Spec:** `docs/superpowers/specs/2026-12-27-task-panel-split-design.md`

## Global Constraints
- Labels go through `__()`; new strings get Uzbek and Russian lines in `flowtask/locale/uz.po` and `ru.po`; `npm run i18n:check` passes.
- No field's behaviour, rights or saving changes. Tests: `npx vitest run`, `npx vue-tsc --noEmit -p tsconfig.json`.
- Organize-group open state: localStorage key `flowtask.detail.more` ("1" open).

## Review Focus
- A field set while "more" is open must not jump away or vanish when the group closes (it is filled now).
- A personal task: Type in Work, no Request group, Organize still hideable.
- An employee (no plan rights) sees no Organize group and no "+ Subtask".
- Files dropped or pasted on a task with no attachments: the upload shows, then the file.
- Narrow panel: the Details toggle shows Request and Organize; wide panel never hides them.

### Task 1: Field groups, empty Organize fields hidden
**Files:** Modify `frontend/src/components/task/TaskDetail.vue`; Test `frontend/src/__tests__/detailLayout.test.ts`
- [ ] Rewrite the group tests: developer Work = Status, Assignee, Priority, Due date; Request = Requester, Type,
  Requested urgency; Organize = Start date, Estimate, Project, Team, Followers, Tags. Employee: Work = Status, Assignee,
  Due date; Request adds Followers. Personal: Work ends with Type, no Request.
- [ ] New tests: with project + tags set, only Project and Tags of Organize are visible (others carry class `hidden`),
  the button reads "4 more fields"; pressing it shows all and reads "Hide empty fields"; the state survives a remount.
- [ ] Run → FAIL; implement (`moreOpen` ref + localStorage, `filled(key)`, class `hidden` on empty closed pairs); run → PASS.

### Task 2: Empty lists become add buttons
**Files:** `TaskDetail.vue`, `Checklist.vue` (expose `focus()`), `Subtasks.vue` (expose `focus()`), `Attachments.vue`
(expose `browse()` and `uploading`); Test `frontend/src/__tests__/detailLayout.test.ts`
- [ ] Tests: empty checklist → no "Add an item" input, a "+ Checklist" button; pressing it shows the input, focused.
  Same for "+ Subtask" / "Add a subtask" (developer only). "+ File" clicks the hidden file input. A task with a checklist
  item shows the list and no "+ Checklist".
- [ ] Run → FAIL; implement; run → PASS; whole suite green.

### Task 3: Two columns, narrow pills, wider drawer
**Files:** `TaskDetail.vue`, `TaskDrawer.vue`, `frontend/src/styles/main.css`
- [ ] Test: the field groups sit in `[data-side]`, the description and timeline in `[data-main]`; the drawer class has `min(920px,72vw)`.
- [ ] Implement layout; build (`npm run build`) and check in the browser at 1920×1000 (two columns), 1024×768 drawer
  (one column: pills after actions, Details collapsed) and 390×844.

### Task 4: Translations, screenshots
- [ ] uz/ru lines for "{0} more fields", "1 more field", "Hide empty fields", "Details"; `npm run i18n:check`.
- [ ] Screenshots into `~/artglass-misollar/2026-12-27/`.
