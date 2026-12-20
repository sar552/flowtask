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


def prefs_dict(doc) -> dict:
	data = {k: doc.get(k) for k in PREF_FIELDS}
	for key in ("favorite_projects", "list_columns"):
		try:
			data[key] = json.loads(data[key]) if data[key] else []
		except ValueError:
			data[key] = []
	return data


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
		if key in ("favorite_projects", "list_columns"):
			value = json.dumps(value or [])
		doc.set(key, value)
	doc.save()
	return prefs_dict(doc)


# ---------------------------------------------------------------- notifications


@frappe.whitelist()
def notifications(start: int = 0, limit: int = 30):
	_require_access()
	rows = frappe.get_list(
		"Notification Log",
		filters={"for_user": frappe.session.user, "document_type": "FlowTask Task"},
		fields=["name", "subject", "read", "document_name", "from_user", "creation"],
		order_by="creation desc",
		start=cint(start),
		page_length=max(1, min(cint(limit), 100)),
	)
	from flowtask.api.tasks import user_cards

	return {"items": rows, "users": user_cards({r.from_user for r in rows}), "unread": unread_count()}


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
	for row in frappe.get_list("Notification Log", filters=filters, pluck="name", page_length=1000):
		frappe.db.set_value("Notification Log", row, "read", 1, update_modified=False)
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
		page_length=100,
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
