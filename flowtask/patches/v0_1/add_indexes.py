"""Indexes for the permission predicate and everyday lists (audit B-27).

Frappe runs `on_doctype_update` when a DocType is synced; existing sites get them here."""

from flowtask.flowtask.doctype.flowtask_follower.flowtask_follower import on_doctype_update as follower_indexes
from flowtask.flowtask.doctype.flowtask_project_member.flowtask_project_member import (
	on_doctype_update as member_indexes,
)
from flowtask.flowtask.doctype.flowtask_task.flowtask_task import on_doctype_update as task_indexes
from flowtask.flowtask.doctype.flowtask_time_entry.flowtask_time_entry import on_doctype_update as time_indexes


def execute():
	task_indexes()
	time_indexes()
	follower_indexes()
	member_indexes()
