"""Older subtasks follow the rules that 0.0.2 applies to new ones.

0.0.1 put new subtasks in the Inbox and did not make a personal task's subtasks personal, so a
subtask of someone's private task was visible to the team. Now:

- a subtask of a personal (Private) task is Private too, at any depth. Its assignee stays (they
  keep seeing it); an empty assignee becomes the subtask's owner, as for a new one. The parent's
  owner and followers follow it, so whoever saw the parent still sees it.
- a subtask still in the Inbox moves to To Do: only developers create subtasks, so it is planned
  work, not an incoming request.

Safe to run again: rows already in line are left alone, and `modified` is not touched.
"""

import frappe

TASK = "FlowTask Task"


def execute():
	_private_subtasks()
	_inbox_subtasks()


def _private_subtasks():
	for _depth in range(50):  # one pass per level of nesting; parents cannot form a loop
		rows = frappe.db.sql(
			"""
			select c.name, c.owner, c.assigned_to, p.name as parent, p.owner as parent_owner
			from `tabFlowTask Task` c
			join `tabFlowTask Task` p on p.name = c.parent_task
			where p.visibility = 'Private' and ifnull(c.visibility, '') != 'Private'
			""",
			as_dict=True,
		)
		if not rows:
			return
		for row in rows:
			assignee = row.assigned_to or row.owner
			frappe.db.set_value(TASK, row.name, {"visibility": "Private", "assigned_to": assignee}, update_modified=False)
			people = {row.parent_owner, *frappe.get_all("FlowTask Follower", filters={"parent": row.parent, "parenttype": TASK}, pluck="user")}
			following = set(frappe.get_all("FlowTask Follower", filters={"parent": row.name, "parenttype": TASK}, pluck="user"))
			missing = sorted(people - following - {row.owner, assignee, None})
			if missing:
				doc = frappe.get_doc(TASK, row.name)
				for user in missing:
					doc.append("followers", {"user": user}).db_insert()


def _inbox_subtasks():
	for name in frappe.get_all(TASK, filters={"parent_task": ["is", "set"], "status": "Inbox"}, pluck="name"):
		frappe.db.set_value(TASK, name, "status", "To Do", update_modified=False)
