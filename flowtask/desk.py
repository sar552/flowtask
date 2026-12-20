"""Frappe Desk's Assign To and comment box on FlowTask tasks.

Desk checks only read access before an assignment, writes ``assigned_to`` straight to the
database (no FlowTask rules, history or notifications) and, when an assignment is removed, clears
the field whoever was named. Its comments go to Frappe's Comment table, which FlowTask neither
shows nor notifies about. Here both follow FlowTask: an assignment is saved through the task
itself, and a Desk comment is refused with a pointer to FlowTask. Other doctypes keep Desk's
behaviour unchanged.
"""

import json

import frappe
from frappe import _
from frappe.desk.form import assign_to as desk_assign

TASK = "FlowTask Task"


def _set_assignee(name: str, user: str | None):
	"""Saves the assignee through the task, so FlowTask decides who may assign whom and records it."""
	task = frappe.get_doc(TASK, name)
	task.check_permission("write")
	if (task.assigned_to or None) != (user or None):
		task.assigned_to = user
		task.save()
		# assigned_to is a permlevel-1 field: for a user without that level Frappe quietly puts the
		# old value back on save, and Desk would then write the new one straight to the database
		if (task.assigned_to or None) != (user or None):
			frappe.throw(_("You cannot change who is assigned to this task"), frappe.PermissionError)


def _close_todos(name: str, user: str, status: str):
	for todo in frappe.get_all(
		"ToDo",
		filters={"reference_type": TASK, "reference_name": name, "allocated_to": user, "status": "Open"},
		pluck="name",
	):
		doc = frappe.get_doc("ToDo", todo)
		doc.status = status
		doc.save(ignore_permissions=True)


def _unassign(name: str, user: str, status: str):
	task = frappe.get_doc(TASK, name)
	task.check_permission("write")
	if user and task.assigned_to == user:
		_set_assignee(name, None)
	_close_todos(name, user, status)
	return desk_assign.get({"doctype": TASK, "name": name})


# ---------------------------------------------------------------- doc events


def todo_before_insert(doc, method=None):
	"""Every new Desk assignment (Assign To, add_multiple, server code) goes through the task."""
	if doc.reference_type == TASK and doc.reference_name and doc.status == "Open" and doc.allocated_to:
		_set_assignee(doc.reference_name, doc.allocated_to)


def comment_before_insert(doc, method=None):
	if doc.reference_doctype == TASK and doc.comment_type == "Comment":
		frappe.throw(
			_(
				"Comments on FlowTask tasks are written in FlowTask, so the requester and the team see them and are notified. Open {0} in FlowTask."
			).format(f'<a href="/flowtask/task/{doc.reference_name}">{doc.reference_name}</a>'),
			title=_("Use FlowTask"),
		)


# ---------------------------------------------------------------- Desk methods (override_whitelisted_methods)


@frappe.whitelist()
def remove(doctype: str, name: str | int, assign_to: str):
	if doctype == TASK:
		return _unassign(str(name), assign_to, "Cancelled")
	return desk_assign.remove(doctype, name, assign_to)


@frappe.whitelist()
def close(doctype: str, name: str, assign_to: str):
	if doctype == TASK:
		if assign_to != frappe.session.user:
			frappe.throw(_("Only the assignee can complete this to-do."))
		return _unassign(name, assign_to, "Closed")
	return desk_assign.close(doctype, name, assign_to)


@frappe.whitelist()
def remove_multiple(doctype: str, names: str):
	if doctype != TASK:
		return desk_assign.remove_multiple(doctype, names)
	for name in json.loads(names):
		for assignment in desk_assign.get({"doctype": TASK, "name": name}) or []:
			_unassign(name, assignment.get("owner"), "Cancelled")
