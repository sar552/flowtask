"""Fills columns added after the first tasks were created.

- request_notified: requests that existed before the flag was introduced were already announced,
  so the scheduled sweep must not announce them again.
- priority_rank / due_sort: computed on save; rows saved before these columns existed hold NULL
  and would sort first in "My tasks".
Nothing else is changed and `modified` stays as it was.
"""

import frappe

from flowtask.flowtask.doctype.flowtask_task.flowtask_task import NO_DUE, PRIORITY_RANK


def execute():
	task = frappe.qb.DocType("FlowTask Task")
	frappe.qb.update(task).set(task.request_notified, 1).where(task.request_notified == 0).run()
	for priority, rank in PRIORITY_RANK.items():
		frappe.qb.update(task).set(task.priority_rank, rank).where(
			(task.priority == priority) & (task.priority_rank.isnull())
		).run()
	frappe.qb.update(task).set(task.priority_rank, PRIORITY_RANK["No Priority"]).where(
		task.priority_rank.isnull()
	).run()
	for row in frappe.get_all("FlowTask Task", filters={"due_sort": ["is", "not set"]}, fields=["name", "due_date"]):
		frappe.db.set_value("FlowTask Task", row.name, "due_sort", row.due_date or NO_DUE, update_modified=False)
