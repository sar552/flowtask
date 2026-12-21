"""File events for FlowTask attachments: who may delete a file, and the task history."""

import frappe
from frappe import _

from flowtask.permissions import access_level

TARGETS = ("FlowTask Task", "FlowTask Comment", "FlowTask Internal Note")


def may_delete(file, user: str | None = None) -> bool:
	"""The uploader or a manager. An employee removes their own file only while the request is
	still in Inbox: once a developer works on it, the file is part of the record."""
	user = user or frappe.session.user
	if user == "Administrator":
		return True
	if not frappe.db.exists(file.attached_to_doctype, file.attached_to_name):
		# Frappe removes a deleted document's files after the document itself is gone
		return True
	lvl = access_level(user)
	if lvl == "manager":
		return True
	if file.owner != user:
		return False
	if lvl in ("developer", "worker") or file.attached_to_doctype != "FlowTask Task":
		return True
	return frappe.db.get_value("FlowTask Task", file.attached_to_name, "status") == "Inbox"


def _log(file, activity_type):
	task = frappe.get_doc("FlowTask Task", file.attached_to_name)
	task._log(activity_type, to_value=file.file_name, internal=False)
	from flowtask import notify as nt

	nt.broadcast(task, extra={"event": "attachments"})


def after_insert(doc, method=None):
	if doc.attached_to_doctype == "FlowTask Task" and doc.attached_to_name:
		_log(doc, "Attachment Added")


def on_trash(doc, method=None):
	if doc.attached_to_doctype not in TARGETS or not doc.attached_to_name:
		return
	# checked here, not only in the API: Desk's remove-attachment and REST delete land here too
	if not may_delete(doc):
		frappe.throw(_("Only the person who attached this file, or a manager, can remove it"), frappe.PermissionError)
	if frappe.flags.get("flowtask_deleting_task") == doc.attached_to_name:
		return  # the whole task is being deleted with its history
	if doc.attached_to_doctype == "FlowTask Task" and frappe.db.exists("FlowTask Task", doc.attached_to_name):
		_log(doc, "Attachment Removed")
