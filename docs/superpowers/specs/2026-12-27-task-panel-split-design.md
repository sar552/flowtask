# Task panel: two columns, empty fields hidden (2026-12-27)

## Why
Users find the task panel hard to read: which task it is and what the work is. The fields came first
(15 rows, 7 of them empty "Choose" on a typical request) and the description, the actual work, sat
below them. The owner asked to simplify, hide what is rarely used, and split the panel.

## Approaches
Mockups `~/artglass-misollar/2026-12-27/01..03`:
- **A, two columns (picked):** work on the left (title, actions, description, lists, comments), fields in
  a right column. The drawer widens from 680 to 920 px.
- B, one column: the four main fields as pills under the title, the rest behind "Details".
The owner picked A. On narrow screens A falls back to the phone layout shown in mockup 03.

## Design
- **Wide panel** (the panel is at least 768 px wide: the drawer on screens from about 1070 px, and the
  full task page): two columns. Left: notices, title, meta, actions, description, checklist, subtasks,
  attachments, time, timeline and composer. Right: a 260 px field column.
- **Drawer width:** `min(920px, 72vw)`, at least 560 px (was `min(680px, 58vw)`).
- **Narrow panel** (phones, small laptops): one column. After the actions: the Work fields as a row of
  pills (labels kept for screen readers). After the description: a "Details" line summing up the
  request (requester · type · urgency); pressing it shows the Request and Organize groups.
- **Groups:**
  - Work: Status, Assignee, Priority (team only), Due date; a personal task adds its Type here.
  - Request (not on a personal task): Requester, Type, Requested urgency; an employee also sees Followers when there are any.
  - Organize (team only): Start date, Estimate, Project, Team (staff), Followers, Tags.
    An empty one is hidden until "N more fields" is pressed; a filled one always shows. The button then
    reads "Hide empty fields". Open or closed is remembered on this device.
- **Empty lists:** an empty Checklist or Subtasks list and an empty Attachments section are replaced by
  one row of small buttons, "+ Checklist", "+ Subtask", "+ File". The first two open their list with the
  cursor in its input; "+ File" opens the file picker. A list with items shows as before. Dropping or
  pasting files still works with the section hidden, and uploads in progress show it.
- Rights, pickers, saving and every field's behaviour stay as they are: only placement changes.

## Not in scope
Field order inside a group, new fields, the board, the list.

## Left to the builder
Exact spacing and colours, within the existing tokens; the summary line's wording when a value is missing.
