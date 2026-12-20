"""Daily due-date reminders (scheduler). Each task is reminded at most once per kind."""

import frappe
from frappe.utils import add_days, getdate, nowdate

from flowtask import notify as nt
from flowtask.permissions import OPEN_STATUSES


def send_due_reminders():
	today = getdate(nowdate())
	days = frappe.db.get_single_value("FlowTask Settings", "due_soon_days") or 1
	soon = add_days(today, days)
	fields = ["name", "assigned_to", "due_date", "due_soon_notified", "overdue_notified"]
	open_ = ["status", "in", list(OPEN_STATUSES)]

	for row in frappe.get_all(
		"FlowTask Task",
		filters=[open_, ["archived", "=", 0], ["assigned_to", "is", "set"], ["due_date", ">=", today], ["due_date", "<=", soon], ["due_soon_notified", "is", "not set"]],
		fields=fields,
	):
		_remind(row.name, "due_soon", "due_soon_notified", today)

	for row in frappe.get_all(
		"FlowTask Task",
		filters=[open_, ["archived", "=", 0], ["assigned_to", "is", "set"], ["due_date", "<", today], ["overdue_notified", "is", "not set"]],
		fields=fields,
	):
		_remind(row.name, "overdue", "overdue_notified", today)


def _remind(name, event, flag_field, today):
	task = frappe.get_doc("FlowTask Task", name)
	# the reminder comes from the system, so nobody is skipped as "the actor"
	nt.notify(task, event, [task.assigned_to], actor="Administrator")
	frappe.db.set_value("FlowTask Task", name, flag_field, today, update_modified=False)
	frappe.db.commit()  # nosemgrep: scheduler job, one task at a time
