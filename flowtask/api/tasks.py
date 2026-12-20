"""Task endpoints used by the FlowTask frontend.

Every query goes through frappe.get_list / Document permission checks, so the
`has_permission` and query-condition hooks in flowtask.permissions apply.
"""

import json

import frappe
from frappe import _
from frappe.utils import add_days, cint, get_datetime, getdate, now_datetime, nowdate

from flowtask.permissions import CLOSED_STATUSES, OPEN_STATUSES, access_level, is_manager, is_staff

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
	if is_staff():
		fields = fields + STAFF_FIELDS
	return fields


def _today():
	return getdate(nowdate())


def view_filters(view: str, project: str | None = None) -> list:
	user = frappe.session.user
	today = str(_today())
	open_ = ["status", "in", list(OPEN_STATUSES)]
	not_archived = ["archived", "=", 0]
	views = {
		"inbox": [["status", "=", "Inbox"], not_archived, ["visibility", "=", "Standard"]],
		"my": [["assigned_to", "=", user], open_, not_archived],
		"today": [["assigned_to", "=", user], open_, ["due_date", "<=", today], not_archived],
		"today_done": [["assigned_to", "=", user], ["status", "=", "Done"], ["completed_on", ">=", today + " 00:00:00"]],
		"upcoming": [["assigned_to", "=", user], open_, ["due_date", ">", today], not_archived],
		"overdue": [open_, ["due_date", "<", today], not_archived],
		"all": [],
		"personal": [["visibility", "=", "Private"], ["owner", "=", user]],
		"requests": [["requested_by", "=", user]],
		"requests_active": [["requested_by", "=", user], open_],
		"requests_completed": [["requested_by", "=", user], ["status", "in", list(CLOSED_STATUSES)]],
		"project": [["project", "=", project or "-"]],
		"board": [not_archived],
	}
	if view not in views:
		frappe.throw(_("Unknown view"))
	staff_only = {"inbox", "my", "today", "today_done", "upcoming", "overdue", "personal", "project", "board"}
	if view in staff_only:
		_require_staff()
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
	if is_staff():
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
			out.append([field, op, value])
	if "archived" in filters and is_manager():
		out.append(["archived", "=", 1 if filters.get("archived") else 0])
	elif not filters.get("include_archived"):
		out.append(["archived", "=", 0])
	return out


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
	if is_staff():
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
		if bits[0] in ("priority_rank", "rank", "day_order") and not is_staff():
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
	all_filters = view_filters(view, project) + user_filters(_json(filters, {}) or {})
	rows = frappe.get_list(
		"FlowTask Task",
		fields=list_fields(),
		filters=all_filters,
		or_filters=search_or_filters(search),
		order_by=_order(sort, view),
		start=start,
		page_length=page_length + 1,
	)
	has_more = len(rows) > page_length
	rows = rows[:page_length]
	decorate(rows)
	return {"tasks": rows, "has_more": has_more, "users": users_for(rows)}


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
		page_length=100,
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
		page_length=100,
	)
	rows = asked + to_confirm
	decorate(rows)
	return {"tasks": rows, "has_more": False, "users": users_for(rows)}


def decorate(rows: list[dict]):
	"""Adds comment, attachment, subtask and checklist counts in a few batched queries."""
	names = [r["name"] for r in rows]
	for r in rows:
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
	if not frappe.db.exists("FlowTask Task", name):
		frappe.throw(_("Task {0} not found").format(name), frappe.DoesNotExistError)
	doc = frappe.get_doc("FlowTask Task", name)
	doc.check_permission(ptype)
	return doc


def _check_fresh(doc, modified: str | None):
	if modified and str(doc.modified) != str(get_datetime(modified)):
		frappe.throw(
			_("Someone else changed this task. The latest version is now shown."),
			frappe.TimestampMismatchError,
		)


def serialize(doc) -> dict:
	from flowtask.permissions import can_write_task

	user = frappe.session.user
	staff = is_staff()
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
	data["attachments"] = frappe.get_all(
		"File",
		filters={"attached_to_doctype": "FlowTask Task", "attached_to_name": doc.name},
		fields=["name", "file_name", "file_url", "file_size", "is_private", "owner", "creation"],
		order_by="creation asc",
	)
	subtasks = frappe.get_list(
		"FlowTask Task",
		filters={"parent_task": doc.name},
		fields=list_fields(),
		order_by="creation asc",
		page_length=100,
	)
	decorate(subtasks)
	data["subtasks"] = subtasks
	parent = None
	if doc.parent_task and frappe.has_permission("FlowTask Task", "read", doc=doc.parent_task):
		parent = frappe.db.get_value("FlowTask Task", doc.parent_task, ["name", "title", "status"], as_dict=True)
	data["parent"] = parent
	project = None
	if staff and doc.get("project"):
		project = frappe.db.get_value(
			"FlowTask Project", doc.project, ["name", "project_name", "color", "icon"], as_dict=True
		)
	data["project_info"] = project
	can_write = can_write_task(doc, user)
	requester = user in (doc.requested_by, doc.owner)
	data["can"] = {
		"edit": can_write and (staff or doc.status == "Inbox"),
		"plan": can_write and staff,
		"comment": True,
		"internal": staff,
		"follow": can_write,
		"track_time": staff and doc.visibility != "Private" or user == doc.owner,
		"actions": available_actions(doc, staff, requester),
	}
	people = [doc.assigned_to, doc.requested_by, doc.owner, *data["followers"]]
	people += [c["done_by"] for c in data["checklist"]]
	people += [a["owner"] for a in data["attachments"]]
	data["users"] = users_for(subtasks, people)
	return data


def available_actions(doc, staff: bool, requester: bool) -> list[str]:
	s = doc.status
	actions = []
	if staff:
		if s == "Inbox":
			actions += ["accept", "duplicate", "reject"]
		if s not in ("Done", "Cancelled"):
			actions += ["request_info", "complete"]
			if s != "Inbox":
				actions += ["duplicate", "reject"]
		if s == "Done":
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
	if not is_staff():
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
	if not is_staff():
		allowed = {k: v for k, v in allowed.items() if k in ("title", "description", "task_type", "requested_urgency")}
	_apply(doc, allowed)
	doc.insert()
	return serialize(doc)


@frappe.whitelist(methods=["POST"])
def update_task(name: str, values, modified: str | None = None):
	_require_access()
	values = _json(values, {}) or {}
	doc = _load(name, "write")
	_check_fresh(doc, modified)
	doc.flags.status_reason = (values.pop("reason", None) or "").strip() or None
	_apply(doc, values)
	doc.save()
	return serialize(doc)


@frappe.whitelist(methods=["POST"])
def task_action(name: str, action: str, reason: str | None = None, values=None, modified: str | None = None):
	_require_access()
	doc = _load(name)
	_check_fresh(doc, modified)
	doc.run_action(action, reason=reason, **(_json(values, {}) or {}))
	return serialize(doc)


@frappe.whitelist(methods=["POST"])
def bulk_update(names, values):
	_require_staff()
	names = (_json(names, []) or [])[:200]
	values = {k: v for k, v in (_json(values, {}) or {}).items() if k in ("status", "assigned_to", "priority", "due_date", "project")}
	if not values:
		frappe.throw(_("Nothing to change"))
	updated, failed = [], []
	for name in names:
		try:
			doc = _load(name, "write")
			_apply(doc, values)
			doc.save()
			updated.append(name)
		except Exception as e:
			frappe.clear_last_message()
			failed.append({"name": name, "error": str(e) or type(e).__name__})
	return {"updated": updated, "failed": failed}


@frappe.whitelist(methods=["POST"])
def move_task(name: str, status: str, before: str | None = None, after: str | None = None, modified: str | None = None):
	"""Board drag-and-drop: `before`/`after` are the neighbours in the target column after the drop."""
	_require_staff()
	if status not in STATUSES:
		frappe.throw(_("Unknown status"))
	doc = _load(name, "write")
	_check_fresh(doc, modified)
	ranks = {}
	for neighbour in (before, after):
		if neighbour and neighbour != name:
			ranks[neighbour] = frappe.db.get_value("FlowTask Task", neighbour, "rank")
	above = ranks.get(before)
	below = ranks.get(after)
	if above is not None and below is not None:
		rank = (above + below) / 2
		if abs(below - above) < 1e-6:
			_rebalance(status)
			return move_task(name, status, before, after)
	elif above is not None:
		rank = above + 1
	elif below is not None:
		rank = below - 1
	else:
		rank = doc.rank or 0
	doc.rank = rank
	doc.status = status
	doc.save()
	return serialize(doc)


def _rebalance(status: str):
	rows = frappe.get_list(
		"FlowTask Task", filters={"status": status, "archived": 0}, fields=["name"], order_by="rank asc", page_length=5000
	)
	for i, row in enumerate(rows):
		frappe.db.set_value("FlowTask Task", row.name, "rank", float(i * 10), update_modified=False)


@frappe.whitelist(methods=["POST"])
def reorder_day(names):
	"""Saves the developer's own order of the Today list."""
	_require_staff()
	names = (_json(names, []) or [])[:300]
	for i, name in enumerate(names):
		doc = _load(name, "write")
		if doc.assigned_to != frappe.session.user:
			continue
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
		fields=["name", "title", "status"] + (["project"] if is_staff() else []),
		or_filters=search_or_filters(q),
		order_by="modified desc",
		page_length=max(1, min(cint(limit), 20)),
	)
	return rows


@frappe.whitelist()
def calendar(start: str, end: str, filters=None):
	_require_staff()
	start, end = getdate(start), getdate(end)
	if (end - start).days > 62:
		frappe.throw(_("The date range is too long"))
	rows = frappe.get_list(
		"FlowTask Task",
		fields=list_fields(),
		filters=[["due_date", ">=", str(start)], ["due_date", "<=", str(end)]] + user_filters(_json(filters, {}) or {}),
		order_by="due_date asc, priority_rank asc",
		page_length=1000,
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
		"requests_active": count([["requested_by", "=", user], open_]),
	}
	if is_staff():
		result.update(
			inbox=count([["status", "=", "Inbox"], ["archived", "=", 0], ["visibility", "=", "Standard"]]),
			my=count([["assigned_to", "=", user], open_, ["archived", "=", 0]]),
			today=count([["assigned_to", "=", user], open_, ["due_date", "<=", today], ["archived", "=", 0]]),
			overdue=count([open_, ["due_date", "<", today], ["archived", "=", 0]]),
		)
	return result


@frappe.whitelist(methods=["POST"])
def set_tags(name: str, tags):
	_require_staff()
	from frappe.desk.doctype.tag.tag import DocTags

	doc = _load(name, "write")
	wanted = [t.strip()[:60] for t in (_json(tags, []) or []) if isinstance(t, str) and t.strip()][:20]
	current = [t for t in (doc.get("_user_tags") or "").split(",") if t]
	tagger = DocTags("FlowTask Task")
	for tag in set(current) - set(wanted):
		tagger.remove(name, tag)
	for tag in wanted:
		if tag not in current:
			tagger.add(name, tag)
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
	frappe.delete_doc("File", file)
	return {"ok": True}
