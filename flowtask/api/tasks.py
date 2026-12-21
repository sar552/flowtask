"""Task endpoints used by the FlowTask frontend.

Every query goes through frappe.get_list / Document permission checks, so the
`has_permission` and query-condition hooks in flowtask.permissions apply.
"""

import json
import re

import frappe
from frappe import _
from frappe.utils import add_days, cint, get_datetime, getdate, now_datetime, strip_html

from flowtask import freshness
from flowtask.permissions import (
	CLOSED_STATUSES,
	OPEN_STATUSES,
	access_level,
	can_see_internal,
	is_manager,
	is_staff,
	user_today,
	works_tasks,
)

STATUSES = ("Inbox", "To Do", "In Progress", "Waiting", "In Review", "Done", "Cancelled")
PRIORITIES = ("Urgent", "High", "Medium", "Low", "No Priority")
URGENCIES = ("Low", "Medium", "High", "Urgent")

BASE_FIELDS = [
	"name",
	"title",
	"status",
	"task_type",
	"requested_urgency",
	"requested_by",
	"visibility",
	"archived",
	"modified",
	"creation",
	"owner",
	"completed_on",
	"confirmed_on",
	"waiting_on",
	"reopen_requested",
	"parent_task",
	"department",
]
LEVEL1_FIELDS = ["assigned_to", "due_date"]
STAFF_FIELDS = [
	"priority",
	"project",
	"team",
	"start_date",
	"estimated_minutes",
	"actual_minutes",
	"rank",
	"day_order",
	"duplicate_of",
	"assigned_by",
	"_user_tags",
]
SORTABLE = {"modified", "creation", "due_sort", "priority_rank", "rank", "day_order", "title", "status", "completed_on"}
MAX_PAGE = 200


def _require_access():
	if not access_level():
		frappe.throw(_("You do not have access to FlowTask"), frappe.PermissionError)


def _require_staff():
	if not is_staff():
		frappe.throw(_("Only developers and managers can do this"), frappe.PermissionError)


def _require_worker():
	"""Staff and workers: people who do tasks. Each task is still checked on its own."""
	if not works_tasks():
		frappe.throw(_("Only people who do tasks can do this"), frappe.PermissionError)


def _json(value, default=None):
	if value in (None, ""):
		return default
	if isinstance(value, str):
		try:
			return json.loads(value)
		except ValueError:
			frappe.throw(_("Invalid request"))
	return value


def list_fields() -> list[str]:
	fields = BASE_FIELDS + LEVEL1_FIELDS
	if works_tasks():
		fields = fields + STAFF_FIELDS
	return fields


# Frappe compares an empty date as 0001-01-01, so "< today" would match tasks with no due date.
HAS_DUE = ["due_date", "is", "set"]


def _today():
	return user_today()


def view_filters(view: str, project: str | None = None) -> list:
	user = frappe.session.user
	today = str(_today())
	open_ = ["status", "in", list(OPEN_STATUSES)]
	not_archived = ["archived", "=", 0]
	# an employee's requests are everything they may read: their own and the tasks shared with them;
	# a developer's, manager's or worker's "My requests" are the requests they made
	mine = [["requested_by", "=", user]] if works_tasks() else []
	views = {
		"inbox": [["status", "=", "Inbox"], not_archived, ["visibility", "=", "Standard"]],
		"my": [["assigned_to", "=", user], open_, not_archived],
		"today": [["assigned_to", "=", user], open_, HAS_DUE, ["due_date", "<=", today], not_archived],
		"today_done": [["assigned_to", "=", user], ["status", "=", "Done"], ["completed_on", ">=", today + " 00:00:00"]],
		"upcoming": [["assigned_to", "=", user], open_, ["due_date", ">", today], not_archived],
		"overdue": [open_, HAS_DUE, ["due_date", "<", today], not_archived],
		"all": [],
		"personal": [["visibility", "=", "Private"], ["owner", "=", user]],
		"requests": [*mine],
		"requests_active": [*mine, open_],
		"requests_completed": [*mine, ["status", "in", list(CLOSED_STATUSES)]],
		"project": [["project", "=", project or "-"]],
		"board": [not_archived],
	}
	if view not in views:
		frappe.throw(_("Unknown view"))
	if view == "inbox":
		_require_staff()  # triage is the developers': a worker never sees other people's requests
	elif view in {"my", "today", "today_done", "upcoming", "overdue", "personal", "project", "board"}:
		_require_worker()
	return [list(f) for f in views[view]]


def user_filters(filters: dict) -> list:
	out = []
	if not filters:
		return out

	def pick(key, allowed=None):
		values = filters.get(key)
		if values in (None, "", []):
			return None
		values = values if isinstance(values, list) else [values]
		values = [str(v) for v in values][:50]
		if allowed:
			values = [v for v in values if v in allowed]
		return values or None

	if v := pick("status", STATUSES):
		out.append(["status", "in", v])
	if v := pick("task_type"):
		out.append(["task_type", "in", v])
	if v := pick("requested_by"):
		out.append(["requested_by", "in", v])
	if works_tasks():
		if v := pick("priority", PRIORITIES):
			out.append(["priority", "in", v])
		if v := pick("project"):
			out.append(["project", "in", v])
		if v := pick("team"):
			out.append(["team", "in", v])
		if v := pick("tags"):
			for tag in v:
				out.append(["_user_tags", "like", f"%,{tag}%"])
	if v := pick("assigned_to"):
		people = [p for p in v if p != "__unassigned__"]
		if "__unassigned__" in v and not people:
			out.append(["assigned_to", "is", "not set"])
		elif people:
			out.append(["assigned_to", "in", people])
	if filters.get("unassigned"):
		out.append(["assigned_to", "is", "not set"])
	if filters.get("overdue"):
		out.append(HAS_DUE)
		out.append(["due_date", "<", str(_today())])
		out.append(["status", "in", list(OPEN_STATUSES)])
	if filters.get("completed") is True:
		out.append(["status", "=", "Done"])
	elif filters.get("completed") is False:
		out.append(["status", "!=", "Done"])
	for key, field, op in (
		("created_from", "creation", ">="),
		("created_to", "creation", "<="),
		("due_from", "due_date", ">="),
		("due_to", "due_date", "<="),
	):
		if filters.get(key):
			value = str(getdate(filters[key]))
			if field == "creation":
				value += " 00:00:00" if op == ">=" else " 23:59:59"
			if key == "due_to":
				out.append(HAS_DUE)
			out.append([field, op, value])
	return out


def archive_filter(filters: dict | None) -> list:
	"""Archived tasks are out of every list; only a manager opens the archive on purpose."""
	wants_archive = bool((filters or {}).get("archived")) and is_manager()
	return [["archived", "=", 1 if wants_archive else 0]]


def search_or_filters(text: str | None) -> list:
	text = (text or "").strip()[:100]
	if not text:
		return []
	like = f"%{text}%"
	ors = [["title", "like", like], ["description", "like", like], ["name", "like", like]]
	if text.isdigit():
		ors.append(["name", "like", f"%{text.zfill(5)}"])
	people = frappe.get_all(
		"User", filters={"full_name": ["like", like], "enabled": 1}, pluck="name", limit=20
	)
	if people:
		ors.append(["requested_by", "in", people])
		ors.append(["assigned_to", "in", people])
	if works_tasks():
		projects = frappe.get_list(
			"FlowTask Project", filters={"project_name": ["like", like]}, pluck="name", limit=20
		)
		if projects:
			ors.append(["project", "in", projects])
		ors.append(["_user_tags", "like", like])
	return ors


def _order(sort: str | None, view: str) -> str:
	defaults = {
		"inbox": "creation desc",
		"my": "due_sort asc, priority_rank asc, creation desc",
		"today": "day_order asc, priority_rank asc, creation desc",
		"today_done": "completed_on desc",
		"upcoming": "due_sort asc, priority_rank asc",
		"overdue": "due_sort asc, priority_rank asc",
		"board": "rank asc",
		"project": "modified desc",
	}
	if not sort:
		return defaults.get(view, "modified desc")
	parts = []
	for chunk in str(sort).split(",")[:3]:
		bits = chunk.strip().split()
		if not bits or bits[0] not in SORTABLE:
			continue
		if bits[0] in ("priority_rank", "rank", "day_order") and not works_tasks():
			continue
		direction = "desc" if len(bits) > 1 and bits[1].lower() == "desc" else "asc"
		parts.append(f"{bits[0]} {direction}")
	return ", ".join(parts) or defaults.get(view, "modified desc")


@frappe.whitelist()
def list_tasks(
	view: str = "all",
	filters=None,
	search: str | None = None,
	sort: str | None = None,
	start: int = 0,
	page_length: int = 50,
	project: str | None = None,
):
	_require_access()
	page_length = max(1, min(cint(page_length) or 50, MAX_PAGE))
	start = max(0, cint(start))
	all_filters = _list_filters(view, filters, project)
	rows = frappe.get_list(
		"FlowTask Task",
		fields=list_fields(),
		filters=all_filters,
		or_filters=search_or_filters(search),
		order_by=_order(sort, view),
		limit=page_length + 1,
		offset=start,
	)
	has_more = len(rows) > page_length
	rows = rows[:page_length]
	decorate(rows)
	return {"tasks": rows, "has_more": has_more, "users": users_for(rows)}


def _list_filters(view: str, filters, project: str | None) -> list:
	user_values = _json(filters, {}) or {}
	all_filters = [f for f in view_filters(view, project) if f[0] != "archived"]
	return all_filters + user_filters(user_values) + archive_filter(user_values)


@frappe.whitelist()
def board(
	view: str = "board",
	filters=None,
	search: str | None = None,
	project: str | None = None,
	statuses=None,
	page_length: int = 60,
):
	"""Every board column in one request (A-21). Each column is the query list_tasks runs for
	that status, so filters, search and permissions are exactly the same."""
	_require_access()
	known = OPEN_STATUSES + CLOSED_STATUSES
	wanted = [s for s in (_json(statuses, None) or known) if s in known]
	base = {k: v for k, v in (_json(filters, {}) or {}).items() if k != "status"}
	columns, users = {}, {}
	for status in dict.fromkeys(wanted):
		page = list_tasks(
			view=view,
			filters={**base, "status": [status]},
			search=search,
			sort="rank asc",
			page_length=page_length,
			project=project,
		)
		users.update(page.pop("users"))
		page["total"] = len(page["tasks"])
		if page["has_more"]:  # the counter shows the whole column, not the cards loaded (spec §15)
			counted = frappe.get_list(
				"FlowTask Task",
				fields=[{"COUNT": "*", "as": "n"}],
				filters=_list_filters(view, {**base, "status": [status]}, project),
				or_filters=search_or_filters(search),
			)
			page["total"] = counted[0].n if counted else page["total"]
		columns[status] = page
	return {"columns": columns, "users": users}


@frappe.whitelist()
def requests_waiting():
	"""Requester home: requests that wait for the requester (a question, or work to confirm)."""
	_require_access()
	user = frappe.session.user
	fields = list_fields()
	asked = frappe.get_list(
		"FlowTask Task",
		fields=fields,
		filters=[["requested_by", "=", user], ["status", "=", "Waiting"], ["waiting_on", "=", "Requester"]],
		order_by="modified desc",
		limit=100,
	)
	to_confirm = frappe.get_list(
		"FlowTask Task",
		fields=fields,
		filters=[
			["requested_by", "=", user],
			["status", "=", "Done"],
			["confirmed_on", "is", "not set"],
			["completed_on", ">=", str(add_days(_today(), -30))],
		],
		order_by="completed_on desc",
		limit=100,
	)
	rows = asked + to_confirm
	decorate(rows)
	return {"tasks": rows, "has_more": False, "users": users_for(rows)}


def decorate(rows: list[dict]):
	"""Adds what the user may do with each row (can_write: plan it; can_work: move it through its
	statuses) and comment, attachment, subtask and checklist counts, in a few batched queries."""
	from flowtask.permissions import row_rights

	names = [r["name"] for r in rows]
	user = frappe.session.user
	for r in rows:
		r["can_write"], r["can_work"] = row_rights(r, user)
		r.update(comments=0, attachments=0, subtasks=[0, 0], checklist=[0, 0])
		tags = r.pop("_user_tags", None)
		r["tags"] = [t for t in (tags or "").split(",") if t]
	if not names:
		return
	by_name = {r["name"]: r for r in rows}
	for row in frappe.get_all(
		"FlowTask Comment",
		filters={"task": ["in", names]},
		fields=["task", {"COUNT": "*", "as": "n"}],
		group_by="task",
	):
		by_name[row.task]["comments"] = row.n
	for row in frappe.get_all(
		"File",
		filters={"attached_to_doctype": "FlowTask Task", "attached_to_name": ["in", names]},
		fields=["attached_to_name", {"COUNT": "*", "as": "n"}],
		group_by="attached_to_name",
	):
		by_name[row.attached_to_name]["attachments"] = row.n
	for row in frappe.get_list(
		"FlowTask Task",
		filters={"parent_task": ["in", names]},
		fields=["parent_task", "status", {"COUNT": "*", "as": "n"}],
		group_by="parent_task, status",
	):
		counts = by_name[row.parent_task]["subtasks"]
		counts[1] += row.n
		if row.status in CLOSED_STATUSES:
			counts[0] += row.n
	for row in frappe.get_all(
		"FlowTask Checklist Item",
		filters={"parent": ["in", names], "parenttype": "FlowTask Task"},
		fields=["parent", "done", {"COUNT": "*", "as": "n"}],
		group_by="parent, done",
	):
		counts = by_name[row.parent]["checklist"]
		counts[1] += row.n
		if row.done:
			counts[0] += row.n


def users_for(rows: list[dict], extra: list | None = None) -> dict:
	people = set(extra or [])
	for r in rows:
		people.update(r.get(k) for k in ("assigned_to", "requested_by", "owner"))
	return user_cards(people)


def user_cards(people) -> dict:
	people = [p for p in set(people) if p]
	if not people:
		return {}
	return {
		u.name: {"name": u.name, "full_name": u.full_name or u.name, "image": u.user_image}
		for u in frappe.get_all(
			"User", filters={"name": ["in", people]}, fields=["name", "full_name", "user_image"]
		)
	}


# ---------------------------------------------------------------- single task


def _load(name: str, ptype: str = "read"):
	# a task the user may not read answers exactly like a missing one, so IDs cannot be probed
	name = str(name or "")
	if not frappe.db.exists("FlowTask Task", name):
		frappe.throw(_("Task {0} not found").format(name), frappe.DoesNotExistError)
	doc = frappe.get_doc("FlowTask Task", name)
	if not doc.has_permission("read"):
		frappe.clear_last_message()
		frappe.throw(_("Task {0} not found").format(name), frappe.DoesNotExistError)
	if ptype != "read":
		doc.check_permission(ptype)
	return doc


def _check_fresh(doc, modified: str | None):
	if modified and str(doc.modified) != str(get_datetime(modified)):
		frappe.throw(
			_("Someone else changed this task. The latest version is now shown."),
			frappe.TimestampMismatchError,
		)


def serialize(doc) -> dict:
	from flowtask.permissions import can_work_task, can_write_task

	user = frappe.session.user
	# staff and workers do tasks; what a worker may read is already limited by the permission rules
	staff = works_tasks()
	# the base for a later write that does not send `modified` (flowtask/freshness.py)
	freshness.remember(doc, user)
	doc.apply_fieldlevel_read_permissions()
	data = {f: doc.get(f) for f in list_fields() if f != "_user_tags"}
	data["description"] = doc.description
	data["tags"] = [t for t in (doc.get("_user_tags") or "").split(",") if t] if staff else []
	data["followers"] = [r.user for r in doc.followers]
	data["checklist"] = [
		{"name": r.name, "title": r.title, "done": r.done, "done_by": r.done_by, "done_on": r.done_on}
		for r in (doc.get("checklist") or [])
	]
	data["reopen_reason"] = doc.reopen_reason
	from flowtask.api.files import files_of

	data["attachments"] = files_of("FlowTask Task", [doc.name]).get(doc.name, [])
	subtasks = frappe.get_list(
		"FlowTask Task",
		filters={"parent_task": doc.name},
		fields=list_fields(),
		order_by="creation asc",
		limit=100,
	)
	decorate(subtasks)
	data["subtasks"] = subtasks
	parent = None
	if doc.parent_task and frappe.has_permission("FlowTask Task", "read", doc=doc.parent_task):
		parent = frappe.db.get_value("FlowTask Task", doc.parent_task, ["name", "title", "status"], as_dict=True)
	data["parent"] = parent
	project = None
	if staff and doc.get("project") and frappe.has_permission("FlowTask Project", "read", doc=doc.project):
		project = frappe.db.get_value(
			"FlowTask Project", doc.project, ["name", "project_name", "color", "icon"], as_dict=True
		)
	data["project_info"] = project
	can_write = can_write_task(doc, user)
	can_work = can_work_task(doc, user)
	# the same flags a list row carries (decorate), so a row refreshed from this answer stays right
	data["can_write"], data["can_work"] = can_write, can_work
	requester = user in (doc.requested_by, doc.owner)
	data["can"] = {
		"edit": can_write and (staff or doc.status == "Inbox"),
		"plan": can_write and staff,
		# accept, change the status, complete, reopen: the assignee's alone once the task is given
		"work": can_work,
		"comment": True,
		"internal": can_see_internal(doc, user),
		"follow": can_write,
		"manage_followers": can_write and staff,
		"track_time": staff and can_write and (doc.visibility != "Private" or user == doc.owner),
		# the controller has the final word; these only decide which menu entries to offer
		"make_personal": bool(
			can_write
			and staff
			and doc.visibility != "Private"
			and user == doc.owner
			and (not doc.requested_by or doc.requested_by == doc.owner)
			and (not doc.assigned_to or doc.assigned_to == user)
		),
		"make_standard": doc.visibility == "Private" and user == doc.owner,
		"actions": available_actions(doc, staff, requester, can_write, can_work),
	}
	people = [doc.assigned_to, doc.requested_by, doc.owner, *data["followers"]]
	people += [c["done_by"] for c in data["checklist"]]
	people += [a["owner"] for a in data["attachments"]]
	data["users"] = users_for(subtasks, people)
	return data


def available_actions(doc, staff: bool, requester: bool, write: bool = True, work: bool = True) -> list[str]:
	"""Menu entries for the task panel; the controller has the final word. Moving the task along
	(work) is the assignee's; cancelling it (write) is also open to whoever gave it and managers."""
	s = doc.status
	actions = []
	if staff:
		if s == "Inbox":
			# triage of a request (duplicate, reject) is the developers'; a worker withdraws their own
			triage = write and is_staff()
			actions += (["accept"] if work else []) + (["duplicate", "reject"] if triage else [])
		if s not in ("Done", "Cancelled"):
			if work:
				actions += ["request_info", "complete"]
			if s != "Inbox" and write:
				actions += ["duplicate", "reject"]
		if s == "Done" and work:
			actions.append("reopen")
		if is_manager():
			actions.append("restore" if doc.archived else "archive")
	if requester:
		if s == "Inbox" and frappe.db.get_single_value("FlowTask Settings", "requester_can_cancel"):
			actions.append("withdraw")
		if s == "Done":
			if not doc.confirmed_on:
				actions.append("confirm")
			if not doc.reopen_requested:
				actions.append("request_reopen")
	return list(dict.fromkeys(actions))


@frappe.whitelist()
def get_task(name: str):
	_require_access()
	return serialize(_load(name))


EDITABLE = {
	"title",
	"description",
	"task_type",
	"requested_urgency",
	"status",
	"assigned_to",
	"due_date",
	"priority",
	"project",
	"team",
	"start_date",
	"estimated_minutes",
	"parent_task",
	"visibility",
	"requested_by",
}


# What a requester may send to update_task (the controller narrows it further by status).
REQUESTER_FIELDS = {"title", "description", "task_type", "requested_urgency", "followers"}

def _apply(doc, values: dict):
	for key, value in values.items():
		if key in EDITABLE:
			doc.set(key, value if value != "" else None)
	if "followers" in values:
		users = [u for u in (values.get("followers") or []) if isinstance(u, str)][:50]
		doc.set("followers", [{"user": u} for u in dict.fromkeys(users)])
	if "checklist" in values:
		_apply_checklist(doc, values.get("checklist") or [])


def _apply_checklist(doc, items: list):
	if not works_tasks():
		frappe.throw(_("Only developers can change the checklist"), frappe.PermissionError)
	old = {r.name: r for r in doc.checklist}
	rows = []
	for item in items[:200]:
		if not isinstance(item, dict) or not (item.get("title") or "").strip():
			continue
		before = old.get(item.get("name"))
		done = cint(item.get("done"))
		row = {"title": item["title"].strip()[:240], "done": done}
		if before:
			row["name"] = before.name
			row["done_by"], row["done_on"] = before.done_by, before.done_on
		if done and not (before and before.done):
			row["done_by"], row["done_on"] = frappe.session.user, now_datetime()
		elif not done:
			row["done_by"], row["done_on"] = None, None
		rows.append(row)
	doc.set("checklist", rows)


@frappe.whitelist(methods=["POST"])
def create_task(values):
	_require_access()
	values = _json(values, {}) or {}
	doc = frappe.new_doc("FlowTask Task")
	allowed = {k: v for k, v in values.items() if k in EDITABLE | {"followers", "checklist"}}
	if not works_tasks():
		allowed = {k: v for k, v in allowed.items() if k in ("title", "description", "task_type", "requested_urgency")}
	_apply(doc, allowed)
	# the client uploads the request's files next and then calls notify_new_request,
	# so the developer never opens a request whose screenshots have not arrived yet
	doc.flags.defer_new_request = bool(cint(values.get("defer_notify")))
	doc.insert()
	return serialize(doc)


@frappe.whitelist(methods=["POST"])
def notify_new_request(name: str):
	"""Announces the author's request once its files are uploaded. Safe to call twice."""
	_require_access()
	doc = _load(name)
	if doc.owner != frappe.session.user:
		frappe.throw(_("Task {0} not found").format(name), frappe.DoesNotExistError)
	if doc.status == "Inbox" and not is_staff(doc.owner):
		doc.send_new_request_notification()
	return {"ok": True}


@frappe.whitelist(methods=["POST"])
def update_task(name: str, values, modified: str | None = None):
	_require_access()
	values = _json(values, {}) or {}
	doc = _load(name, "write")
	_check_fresh(doc, modified)
	doc.flags.base_version_unknown = not modified
	doc.flags.status_reason = (values.pop("reason", None) or "").strip() or None
	if not works_tasks() and set(values) - REQUESTER_FIELDS:
		# Frappe would quietly drop permlevel fields; refuse instead so the caller knows
		frappe.throw(_("You cannot change this field"), frappe.PermissionError)
	_apply(doc, values)
	doc.save()
	return serialize(doc)


@frappe.whitelist(methods=["POST"])
def task_action(name: str, action: str, reason: str | None = None, values=None, modified: str | None = None):
	_require_access()
	doc = _load(name)
	_check_fresh(doc, modified)
	extra = {k: v for k, v in (_json(values, {}) or {}).items() if k not in ("action", "reason")}
	doc.run_action(action, reason=reason, **extra)
	return serialize(doc)


@frappe.whitelist(methods=["POST"])
def bulk_update(names, values, reason: str | None = None, modified=None):
	"""Applies the same change to many tasks. Each task saves on its own: one refusal (no access,
	a rule, someone else's newer edit) is reported and the rest still save."""
	_require_worker()
	names = (_json(names, []) or [])[:200]
	values = {k: v for k, v in (_json(values, {}) or {}).items() if k in ("status", "assigned_to", "priority", "due_date", "project")}
	if not values:
		frappe.throw(_("Nothing to change"))
	_check_bulk_values(values)
	seen = _json(modified, {}) or {}
	reason = (reason or "").strip() or None
	updated, failed = [], []
	for name in names:
		frappe.db.savepoint("flowtask_bulk")
		try:
			doc = _load(name, "write")
			if seen.get(name):
				_check_fresh(doc, seen[name])
			doc.flags.status_reason = reason
			_apply(doc, values)
			doc.save()
			updated.append(name)
		except (frappe.ValidationError, frappe.PermissionError) as e:
			# undo whatever this one task wrote before it failed; the others stay
			frappe.db.rollback(save_point="flowtask_bulk")
			frappe.clear_last_message()
			failed.append({"name": name, "error": _readable(e)})
	return {"updated": updated, "failed": failed}


def _check_bulk_values(values: dict):
	"""A value that is wrong for every task is refused once, in words, before anything saves."""
	project = values.get("project")
	if project and not (
		frappe.db.exists("FlowTask Project", project) and frappe.has_permission("FlowTask Project", "read", doc=project)
	):
		frappe.throw(_("Project {0} was not found.").format(project))
	user = values.get("assigned_to")
	if user and not frappe.db.get_value("User", {"name": user, "enabled": 1}):
		frappe.throw(_("No active user {0} was found.").format(user))


# a message that names code instead of the problem: a class, a doctype tuple, a snake_case field
_TECHNICAL = re.compile(r"Error\b|Traceback|\[|\b[a-z]+_[a-z_]+\b|FlowTask |Could not find|Insufficient Permission")


def _readable(error) -> str:
	"""One sentence a person can act on, for the bulk result toast (F-51)."""
	if isinstance(error, frappe.DoesNotExistError):
		# the same words for a missing task and one the user may not see
		return _("This task does not exist, or you have no access to it.")
	if isinstance(error, frappe.TimestampMismatchError):
		return _("Someone else changed this task. Reload the list and try again.")
	if isinstance(error, frappe.PermissionError):
		return _("You cannot change this task.")
	if isinstance(error, frappe.MandatoryError):
		return _("A required field of this task is empty.")
	if isinstance(error, frappe.LinkValidationError):
		return _("A value chosen for this task no longer exists.")
	text = strip_html(str(error) or "").strip()
	if not text or _TECHNICAL.search(text):
		return _("This task could not be saved.")
	return text if text[-1] in ".!?" else text + "."


@frappe.whitelist(methods=["POST"])
def move_task(
	name: str,
	status: str,
	before: str | None = None,
	after: str | None = None,
	modified: str | None = None,
	reason: str | None = None,
):
	"""Board drag-and-drop: `before`/`after` are the neighbours in the target column after the drop."""
	_require_worker()
	if status not in STATUSES:
		frappe.throw(_("Unknown status"))
	doc = _load(name, "write")
	_check_fresh(doc, modified)
	above, below = _neighbour_ranks(name, status, before, after)
	if above is not None and below is not None and below - above < 1e-6:
		# no room between them: spread the column out once, then read the ranks again
		_rebalance(status)
		above, below = _neighbour_ranks(name, status, before, after)
	if above is not None and below is not None and below - above >= 1e-6:
		rank = (above + below) / 2
	elif above is not None:
		rank = above + 1
	elif below is not None:
		rank = below - 1
	else:
		rank = doc.rank or 0
	doc.rank = rank
	doc.status = status
	doc.flags.status_reason = (reason or "").strip() or None
	doc.save()
	return serialize(doc)


def _neighbour_ranks(name: str, status: str, before: str | None, after: str | None):
	"""Ranks of the drop neighbours, ignoring any that is the moved card itself, the same task twice,
	in another column, archived or hidden from the user."""
	wanted = [n for n in dict.fromkeys([before, after]) if n and n != name]
	rows = {}
	if wanted:
		rows = {
			r.name: r.rank
			for r in frappe.get_list(
				"FlowTask Task",
				filters={"name": ["in", wanted], "status": status, "archived": 0},
				fields=["name", "rank"],
			)
		}
	above = rows.get(before)
	below = rows.get(after) if after != before else None
	if above is not None and below is not None and above > below:
		above, below = below, above
	return above, below


def _rebalance(status: str):
	rows = frappe.get_list(
		"FlowTask Task", filters={"status": status, "archived": 0}, fields=["name"], order_by="rank asc, creation asc", limit=5000
	)
	for i, row in enumerate(rows):
		frappe.db.set_value("FlowTask Task", row.name, "rank", float(i * 10), update_modified=False)


@frappe.whitelist(methods=["POST"])
def reorder_day(names):
	"""Saves the developer's own order of the Today list."""
	_require_worker()
	names = [n for n in (_json(names, []) or [])[:300] if isinstance(n, str)]
	mine = set(
		frappe.get_list(
			"FlowTask Task",
			filters={"name": ["in", names or ["-"]], "assigned_to": frappe.session.user},
			pluck="name",
			limit=300,
		)
	)
	for i, name in enumerate(names):
		if name in mine:
			frappe.db.set_value("FlowTask Task", name, "day_order", float(i), update_modified=False)
	return {"ok": True}


@frappe.whitelist()
def search(q: str, limit: int = 8):
	_require_access()
	q = (q or "").strip()
	if not q:
		return []
	rows = frappe.get_list(
		"FlowTask Task",
		fields=["name", "title", "status"] + (["project"] if works_tasks() else []),
		filters=[["archived", "=", 0]],
		or_filters=search_or_filters(q),
		order_by="modified desc",
		limit=max(1, min(cint(limit), 20)),
	)
	return rows


@frappe.whitelist()
def calendar(start: str, end: str, filters=None):
	_require_worker()
	start, end = getdate(start), getdate(end)
	if (end - start).days > 62:
		frappe.throw(_("The date range is too long"))
	rows = frappe.get_list(
		"FlowTask Task",
		fields=list_fields(),
		filters=[["due_date", ">=", str(start)], ["due_date", "<=", str(end)]]
		+ user_filters(_json(filters, {}) or {})
		+ archive_filter(_json(filters, {}) or {}),
		order_by="due_date asc, priority_rank asc",
		limit=1000,
	)
	decorate(rows)
	return {"tasks": rows, "has_more": False, "users": users_for(rows)}


@frappe.whitelist()
def counts():
	"""Small counters for the sidebar."""
	_require_access()
	user = frappe.session.user
	today = str(_today())

	def count(filters):
		rows = frappe.get_list("FlowTask Task", filters=filters, fields=[{"COUNT": "*", "as": "n"}])
		return rows[0].n if rows else 0

	open_ = ["status", "in", list(OPEN_STATUSES)]
	result = {
		"requests_waiting": count(
			[["requested_by", "=", user], ["status", "=", "Waiting"], ["waiting_on", "=", "Requester"]]
		)
		+ count(
			[
				["requested_by", "=", user],
				["status", "=", "Done"],
				["confirmed_on", "is", "not set"],
				["completed_on", ">=", str(add_days(_today(), -30))],
			]
		),
		"requests_active": count([*([["requested_by", "=", user]] if works_tasks() else []), open_, ["archived", "=", 0]]),
	}
	if is_staff():
		result["inbox"] = count([["status", "=", "Inbox"], ["archived", "=", 0], ["visibility", "=", "Standard"]])
	if works_tasks():
		result.update(
			my=count([["assigned_to", "=", user], open_, ["archived", "=", 0]]),
			today=count([["assigned_to", "=", user], open_, HAS_DUE, ["due_date", "<=", today], ["archived", "=", 0]]),
			overdue=count([open_, HAS_DUE, ["due_date", "<", today], ["archived", "=", 0]]),
		)
	return result


@frappe.whitelist()
def tag_options(q: str | None = None, limit: int = 50) -> list[dict]:
	"""Tags in use on the tasks this user can read, most used first, for the tag filter.
	Read through the permission-aware list, so a private task's tags never show."""
	_require_worker()
	counts: dict[str, int] = {}
	rows = frappe.get_list(
		"FlowTask Task",
		filters=[["_user_tags", "is", "set"], *archive_filter(None)],
		fields=["_user_tags"],
		limit=2000,
		order_by="modified desc",
	)
	needle = (q or "").strip().lower()
	for row in rows:
		for tag in (row.get("_user_tags") or "").split(","):
			tag = tag.strip()
			if tag and (not needle or needle in tag.lower()):
				counts[tag] = counts.get(tag, 0) + 1
	ranked = sorted(counts.items(), key=lambda kv: (-kv[1], kv[0].lower()))
	return [{"tag": tag, "count": count} for tag, count in ranked[: max(1, min(int(limit or 50), 200))]]


@frappe.whitelist(methods=["POST"])
def set_tags(name: str, tags=None, add=None, remove=None):
	"""Adds or removes tags. Send `add`/`remove` so two people tagging at once both keep their tag;
	`tags` (the whole wanted set) is still accepted."""
	_require_worker()
	from frappe.desk.doctype.tag.tag import DocTags

	def clean(values):
		return [t.strip()[:60] for t in (_json(values, []) or []) if isinstance(t, str) and t.strip()]

	doc = _load(name, "write")
	current = [t for t in (doc.get("_user_tags") or "").split(",") if t]
	if tags is not None:
		wanted = clean(tags)[:20]
		to_add = [t for t in wanted if t not in current]
		to_remove = [t for t in current if t not in wanted]
	else:
		to_add = [t for t in clean(add) if t not in current][: max(0, 20 - len(current))]
		to_remove = [t for t in clean(remove) if t in current]
	tagger = DocTags("FlowTask Task")
	for tag in to_remove:
		tagger.remove(name, tag)
	for tag in to_add:
		tagger.add(name, tag)
	if to_add or to_remove:
		doc._log("Tags", from_value=", ".join(to_remove) or None, to_value=", ".join(to_add) or None)
	doc.reload()
	from flowtask import notify as nt

	nt.broadcast(doc, extra={"event": "updated"})
	return serialize(doc)


@frappe.whitelist(methods=["POST"])
def remove_attachment(file: str):
	_require_access()
	attached = frappe.db.get_value("File", file, ["attached_to_doctype", "attached_to_name"], as_dict=True)
	if not attached or attached.attached_to_doctype not in ("FlowTask Task", "FlowTask Comment", "FlowTask Internal Note"):
		frappe.throw(_("File not found"), frappe.DoesNotExistError)
	if not frappe.has_permission("File", "read", doc=file):
		frappe.throw(_("File not found"), frappe.DoesNotExistError)
	# flowtask.files.on_trash decides who may remove it and writes the history
	frappe.delete_doc("File", file)
	return {"ok": True}
