"""Scheduled jobs: due-date reminders, and announcing requests whose client never came back.

Each task is reminded at most once per kind; moving the due date or reopening the task re-arms it.
"""

import frappe
from frappe.utils import add_days, add_to_date, getdate, now_datetime, nowdate

from flowtask import notify as nt
from flowtask.permissions import OPEN_STATUSES, is_staff, works_tasks

# a request created with files is announced by its client once the uploads finish;
# after this long the scheduler announces it anyway
PENDING_REQUEST_MINUTES = 5


def send_due_reminders():
	today = getdate(nowdate())
	days = frappe.db.get_single_value("FlowTask Settings", "due_soon_days") or 1
	soon = add_days(today, days)
	open_ = ["status", "in", list(OPEN_STATUSES)]
	base = [open_, ["archived", "=", 0], ["assigned_to", "is", "set"]]

	for name in frappe.get_all(
		"FlowTask Task",
		filters=[*base, ["due_date", ">=", today], ["due_date", "<=", soon], ["due_soon_notified", "is", "not set"]],
		pluck="name",
	):
		_remind(name, "due_soon", "due_soon_notified", today)

	for name in frappe.get_all(
		"FlowTask Task",
		filters=[*base, ["due_date", "is", "set"], ["due_date", "<", today], ["overdue_notified", "is", "not set"]],
		pluck="name",
	):
		_remind(name, "overdue", "overdue_notified", today)


def _remind(name, event, flag_field, today):
	"""One task at a time: a failure is logged and the run goes on with the next task."""
	try:
		task = frappe.get_doc("FlowTask Task", name)
		people = [task.assigned_to]
		giver = task.assigned_by or task.owner
		if event == "overdue" and giver != task.assigned_to and works_tasks(giver):
			people.append(giver)  # whoever handed the task over hears that it slipped
		# from the system: nobody is skipped as "the actor", Administrator's own tasks included
		nt.notify(task, event, people, actor="Administrator", system=True)
		frappe.db.set_value("FlowTask Task", name, flag_field, today, update_modified=False)
	except Exception:
		frappe.db.rollback() if not frappe.in_test else None
		frappe.log_error(title=f"FlowTask reminder failed for {name}")
		return
	if not frappe.in_test:
		frappe.db.commit()  # nosemgrep: scheduler job, one task at a time


def send_pending_requests():
	"""Announces employee requests that were created with files but never announced by their client
	(the tab was closed during the upload, the connection dropped)."""
	cutoff = add_to_date(now_datetime(), minutes=-PENDING_REQUEST_MINUTES)
	for name in frappe.get_all(
		"FlowTask Task",
		filters=[["request_notified", "=", 0], ["status", "=", "Inbox"], ["creation", "<", cutoff]],
		pluck="name",
		limit=200,
	):
		try:
			task = frappe.get_doc("FlowTask Task", name)
			if is_staff(task.owner):
				frappe.db.set_value("FlowTask Task", name, "request_notified", 1, update_modified=False)
			else:
				task.send_new_request_notification()
		except Exception:
			frappe.log_error(title=f"FlowTask request announcement failed for {name}")
			continue
		if not frappe.in_test:
			frappe.db.commit()  # nosemgrep: scheduler job, one task at a time
