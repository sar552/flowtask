"""Projects, teams, task types and workspace settings."""

import json

import frappe
from frappe import _
from frappe.utils import cint

from flowtask.permissions import (
	CLOSED_STATUSES,
	OPEN_STATUSES,
	access_level,
	can_see_internal,
	is_manager,
	is_staff,
	staff_users,
	works_tasks,
)

PROJECT_FIELDS = ("project_name", "description", "icon", "color", "project_owner", "team", "visibility", "start_date", "target_date")


def _json(value, default=None):
	if value in (None, ""):
		return default
	return json.loads(value) if isinstance(value, str) else value


def _require_staff():
	if not is_staff():
		frappe.throw(_("Only developers and managers can do this"), frappe.PermissionError)


def _require_manager():
	if not is_manager():
		frappe.throw(_("Only managers can do this"), frappe.PermissionError)


@frappe.whitelist()
def list_projects(include_archived: int = 0, archived_only: int = 0):
	# a worker lists the projects they are a member of (project_query_conditions)
	if not works_tasks():
		_require_staff()
	if cint(archived_only):
		filters = {"archived": 1}
	else:
		filters = {} if cint(include_archived) else {"archived": 0}
	projects = frappe.get_list(
		"FlowTask Project",
		filters=filters,
		fields=["name", "project_name", "icon", "color", "project_owner", "team", "visibility", "start_date", "target_date", "archived", "description", "owner", "modified"],
		order_by="project_name asc",
		limit=500,
	)
	names = [p.name for p in projects]
	progress = {n: {"open": 0, "done": 0, "total": 0} for n in names}
	if names:
		for row in frappe.get_list(
			"FlowTask Task",
			filters=[["project", "in", names], ["archived", "=", 0], ["status", "!=", "Cancelled"]],
			fields=["project", "status", {"COUNT": "*", "as": "n"}],
			group_by="project, status",
		):
			p = progress[row.project]
			p["total"] += row.n
			if row.status == "Done":
				p["done"] += row.n
			elif row.status in OPEN_STATUSES:
				p["open"] += row.n
	members = _members("FlowTask Project Member", "FlowTask Project", names)
	for p in projects:
		p["progress"] = progress.get(p.name)
		p["members"] = members.get(p.name, [])
	return projects


def _members(child: str, parenttype: str, parents: list[str]) -> dict[str, list[str]]:
	"""Members of many projects or teams in one query."""
	out = {}
	if parents:
		for row in frappe.get_all(
			child,
			filters={"parent": ["in", parents], "parenttype": parenttype},
			fields=["parent", "user"],
			order_by="idx asc",
		):
			out.setdefault(row.parent, []).append(row.user)
	return out


def _check_fresh(doc, modified: str | None):
	if modified and str(doc.modified) != str(modified):
		frappe.throw(_("Someone else changed this in the meantime. Reload and try again."), frappe.TimestampMismatchError)


@frappe.whitelist(methods=["POST"])
def save_project(values, name: str | None = None, modified: str | None = None):
	_require_staff()
	values = _json(values, {}) or {}
	if name:
		doc = frappe.get_doc("FlowTask Project", name)
		doc.check_permission("write")
		_check_fresh(doc, modified)
	else:
		doc = frappe.new_doc("FlowTask Project")
		doc.project_owner = frappe.session.user
	for key in PROJECT_FIELDS:
		if key in values:
			doc.set(key, values[key] if values[key] != "" else None)
	if "members" in values:
		doc.set("members", [{"user": u} for u in dict.fromkeys(values.get("members") or []) if u])
	if "archived" in values:
		doc.archived = cint(values["archived"])
	doc.save()
	return doc.as_dict()


@frappe.whitelist()
def list_teams():
	_require_staff()
	teams = frappe.get_list(
		"FlowTask Team",
		fields=["name", "team_name", "lead", "default_assignee", "description", "disabled", "modified"],
		order_by="team_name asc",
		limit=200,
	)
	members = _members("FlowTask Team Member", "FlowTask Team", [t.name for t in teams])
	for t in teams:
		t["members"] = members.get(t.name, [])
	return teams


@frappe.whitelist(methods=["POST"])
def save_team(values, name: str | None = None, modified: str | None = None):
	_require_manager()
	values = _json(values, {}) or {}
	doc = frappe.get_doc("FlowTask Team", name) if name else frappe.new_doc("FlowTask Team")
	if name:
		_check_fresh(doc, modified)
	for key in ("team_name", "lead", "default_assignee", "description", "disabled"):
		if key in values:
			doc.set(key, values[key] if values[key] != "" else None)
	if "members" in values:
		doc.set("members", [{"user": u} for u in dict.fromkeys(values.get("members") or []) if u])
	doc.save()
	return doc.as_dict()


@frappe.whitelist()
def task_types():
	if not access_level():
		frappe.throw(_("You do not have access to FlowTask"), frappe.PermissionError)
	return frappe.get_list(
		"FlowTask Task Type",
		fields=["name", "type_name", "icon", "color", "is_personal", "requester_can_select", "disabled", "sort_order"],
		order_by="sort_order asc, type_name asc",
		limit=100,
	)


@frappe.whitelist(methods=["POST"])
def save_task_type(values, name: str | None = None):
	_require_manager()
	values = _json(values, {}) or {}
	doc = frappe.get_doc("FlowTask Task Type", name) if name else frappe.new_doc("FlowTask Task Type")
	for key in ("type_name", "icon", "color", "is_personal", "requester_can_select", "disabled", "sort_order"):
		if key in values:
			doc.set(key, values[key])
	doc.save()
	return doc.as_dict()


SETTINGS_FIELDS = ("workspace_name", "default_language", "default_team", "default_assignee", "send_email_notifications", "due_soon_days", "requester_can_cancel")


@frappe.whitelist()
def get_settings():
	if not access_level():
		frappe.throw(_("You do not have access to FlowTask"), frappe.PermissionError)
	doc = frappe.get_single("FlowTask Settings")
	return {k: doc.get(k) for k in SETTINGS_FIELDS}


@frappe.whitelist(methods=["POST"])
def save_settings(values):
	_require_manager()
	values = _json(values, {}) or {}
	doc = frappe.get_single("FlowTask Settings")
	for key in SETTINGS_FIELDS:
		if key in values:
			doc.set(key, values[key] if values[key] != "" else None)
	doc.save()
	return {k: doc.get(k) for k in SETTINGS_FIELDS}


@frappe.whitelist()
def people(q: str = "", purpose: str = "assign", task: str | None = None, limit: int = 12):
	"""People pickers.

	assign: developers, managers and workers (developers from the task's team when it has one).
	follow/mention: anyone with a FlowTask role who may read the task (internal-note mentions: staff only).
	Only developers and managers add followers, so an employee's follow search is empty.
	Employees must type at least two letters, so the picker never lists the whole company.
	"""
	from flowtask.api.tasks import _load, user_cards
	from flowtask.permissions import FLOWTASK_ROLES, can_read_task, team_people

	lvl = access_level()
	if not lvl:
		frappe.throw(_("You do not have access to FlowTask"), frappe.PermissionError)
	q = (q or "").strip()[:60]
	limit = max(1, min(cint(limit), 50))
	if lvl == "requester":
		# employees mention people but do not add followers (F-52)
		if len(q) < 2 or purpose == "follow":
			return []
		limit = min(limit, 8)
	doc = None
	if task:
		doc = _load(task)  # a hidden task answers like a missing one
	if purpose in ("assign", "note"):
		# workers are given tasks too; a team limits only which developers are offered
		staff = staff_users(workers=True)
		candidates = list(staff)
		if purpose == "assign" and doc is not None and doc.get("team"):
			members = team_people(doc.get("team"))
			candidates = [u for u, level in staff.items() if level != "developer" or u in members]
	else:
		candidates = list(
			set(
				frappe.get_all(
					"Has Role",
					filters={"role": ["in", list(FLOWTASK_ROLES)], "parenttype": "User"},
					pluck="parent",
				)
			)
			- {"Administrator", "Guest"}
		)
	if not candidates:
		return []
	filters = {"name": ["in", candidates], "enabled": 1}
	or_filters = [["full_name", "like", f"%{q}%"], ["name", "like", f"%{q}%"]] if q else None
	users = frappe.get_all(
		"User", filters=filters, or_filters=or_filters, fields=["name"], order_by="full_name asc", limit=200
	)
	names = [u.name for u in users]
	if doc is not None and purpose in ("mention", "note"):
		# stop as soon as the picker is full instead of checking up to 200 people per keystroke
		readable = []
		for n in names:
			if can_read_task(doc, n) and (purpose != "note" or can_see_internal(doc, n)):
				readable.append(n)
				if len(readable) >= limit:
					break
		names = readable
	cards = user_cards(names[:limit])
	return sorted(cards.values(), key=lambda u: (u["full_name"] or "").lower())
