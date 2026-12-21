"""Tasks assigned before "Assigned By" existed learn who gave them.

Now an assigned task is worked by its assignee alone, and planned by whoever gave it to
them, its author and requester, and managers. For older tasks the giver is read from history:

- the developer or manager who last put the current assignee in "Assigned To" (the Assignment
  line of the task's activity), otherwise
- the task's author, when a developer or manager created it already assigned.

An employee never becomes the giver, and a task whose giver cannot be told keeps the field empty:
its author, requester and managers still plan it. Safe to run again: only empty values are filled,
and `modified` is not touched.
"""

import frappe

from flowtask.permissions import is_staff


def execute():
	rows = frappe.get_all(
		"FlowTask Task",
		filters={"assigned_to": ["is", "set"], "assigned_by": ["is", "not set"]},
		fields=["name", "owner", "assigned_to"],
	)
	for row in rows:
		giver = frappe.db.get_value(
			"FlowTask Activity",
			{"task": row.name, "activity_type": "Assignment", "to_value": row.assigned_to},
			"owner",
			order_by="creation desc",
		)
		if not (giver and is_staff(giver)):
			giver = row.owner if is_staff(row.owner) else None
		if giver:
			frappe.db.set_value("FlowTask Task", row.name, "assigned_by", giver, update_modified=False)
