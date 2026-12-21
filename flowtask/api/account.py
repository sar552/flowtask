"""Per-user things: preferences, notifications, saved views."""

import json

import frappe
from frappe import _
from frappe.utils import cint

from flowtask.permissions import access_level

PREF_FIELDS = (
	"theme",
	"language",
	"sidebar_collapsed",
	"email_notifications",
	"notify_assignment",
	"notify_status",
	"notify_comment",
	"notify_due",
	"favorite_projects",
	"list_columns",
)


def _require_access():
	if not access_level():
		frappe.throw(_("You do not have access to FlowTask"), frappe.PermissionError)


def _prefs_doc(create=False):
	user = frappe.session.user
	if frappe.db.exists("FlowTask User Preferences", user):
		return frappe.get_doc("FlowTask User Preferences", user)
	doc = frappe.new_doc("FlowTask User Preferences")
	doc.user = user
	if create:
		doc.insert()
	return doc


# Optional task-list columns a user can choose per view (frontend lib/columns.ts).
LIST_COLUMNS = ("type", "requester", "project", "due", "priority", "assignee", "tags")


def clean_columns(value) -> dict:
	"""{view: [column, ...]} with known columns only. An old flat list carries no view, so it is dropped."""
	if not isinstance(value, dict):
		return {}
	out = {}
	for view, cols in list(value.items())[:40]:
		if isinstance(view, str) and isinstance(cols, list):
			out[view[:40]] = [c for c in cols if c in LIST_COLUMNS]
	return out


def prefs_dict(doc) -> dict:
	data = {k: doc.get(k) for k in PREF_FIELDS}
	try:
		data["favorite_projects"] = json.loads(data["favorite_projects"]) if data["favorite_projects"] else []
	except ValueError:
		data["favorite_projects"] = []
	try:
		data["list_columns"] = clean_columns(json.loads(data["list_columns"]) if data["list_columns"] else {})
	except ValueError:
		data["list_columns"] = {}
	return data


@frappe.whitelist()
def session_token():
	"""The current session's user and CSRF token. After the user signs in again in another
	tab, the open page uses this to carry on (the page checks the user is still the same)
	instead of reloading and losing what was typed. Same-origin only, like the token the
	/flowtask page itself carries."""
	_require_access()
	from frappe.sessions import get_csrf_token

	return {"user": frappe.session.user, "csrf_token": get_csrf_token()}


@frappe.whitelist()
def get_preferences():
	_require_access()
	return prefs_dict(_prefs_doc())


@frappe.whitelist(methods=["POST"])
def save_preferences(values):
	_require_access()
	values = json.loads(values) if isinstance(values, str) else (values or {})
	doc = _prefs_doc()
	for key in PREF_FIELDS:
		if key not in values:
			continue
		value = values[key]
		if key == "favorite_projects":
			value = json.dumps(value or [])
		elif key == "list_columns":
			value = json.dumps(clean_columns(value))
		doc.set(key, value)
	doc.save()
	return prefs_dict(doc)


# ---------------------------------------------------------------- notifications


@frappe.whitelist()
def notifications(start: int = 0, limit: int = 30):
	_require_access()
	page = max(1, min(cint(limit), 100))
	rows = frappe.get_list(
		"Notification Log",
		filters={"for_user": frappe.session.user, "document_type": "FlowTask Task"},
		fields=["name", "subject", "read", "document_name", "from_user", "creation"],
		order_by="creation desc",
		offset=cint(start),
		limit=page + 1,
	)
	from flowtask.api.tasks import user_cards

	has_more = len(rows) > page
	rows = rows[:page]
	return {
		"items": rows,
		"has_more": has_more,
		"users": user_cards({r.from_user for r in rows}),
		"unread": unread_count(),
	}


@frappe.whitelist()
def unread_count():
	_require_access()
	rows = frappe.get_list(
		"Notification Log",
		filters={"for_user": frappe.session.user, "document_type": "FlowTask Task", "read": 0},
		fields=[{"COUNT": "*", "as": "n"}],
	)
	return rows[0].n if rows else 0


@frappe.whitelist(methods=["POST"])
def mark_read(name: str | None = None, task: str | None = None):
	"""Marks one notification, all of one task's notifications, or all of them as read."""
	_require_access()
	filters = {"for_user": frappe.session.user, "document_type": "FlowTask Task", "read": 0}
	if name:
		filters["name"] = name
	if task:
		filters["document_name"] = task
	# one UPDATE for all of them; the filter keeps it to the user's own notifications
	for attempt in range(3):
		try:
			frappe.db.set_value("Notification Log", filters, "read", 1, update_modified=False)
			break
		except frappe.QueryDeadlockError:
			# MariaDB 11.6.2+ (innodb_snapshot_isolation) refuses the UPDATE when a new notification for
			# this user was committed after this request's first read (error 1020). Nothing was written
			# before this point, so a rollback only takes a fresh snapshot; then the UPDATE goes through.
			if attempt == 2:
				raise
			frappe.db.rollback()
	return {"unread": unread_count()}


# ---------------------------------------------------------------- saved views


@frappe.whitelist()
def saved_views():
	_require_access()
	rows = frappe.get_list(
		"FlowTask Saved View",
		filters={"owner": frappe.session.user},
		fields=["name", "title", "view_type", "is_favorite", "query", "sort_order_index"],
		order_by="sort_order_index asc, creation asc",
		limit=100,
	)
	for r in rows:
		try:
			r["query"] = json.loads(r["query"] or "{}")
		except ValueError:
			r["query"] = {}
	return rows


@frappe.whitelist(methods=["POST"])
def save_view(values, name: str | None = None):
	_require_access()
	values = json.loads(values) if isinstance(values, str) else (values or {})
	if name:
		doc = frappe.get_doc("FlowTask Saved View", name)
		doc.check_permission("write")
	else:
		doc = frappe.new_doc("FlowTask Saved View")
	for key in ("title", "view_type", "is_favorite", "sort_order_index"):
		if key in values:
			doc.set(key, values[key])
	if "query" in values:
		doc.query = json.dumps(values["query"] or {})
	doc.save()
	return {"name": doc.name}


@frappe.whitelist(methods=["POST"])
def delete_view(name: str):
	_require_access()
	frappe.delete_doc("FlowTask Saved View", name)
	return {"ok": True}
