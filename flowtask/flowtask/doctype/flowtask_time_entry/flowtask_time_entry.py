# Copyright (c) 2026, ArtGlass and contributors
# For license information, please see license.txt

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import get_datetime, time_diff_in_seconds

from flowtask.permissions import is_manager


class FlowTaskTimeEntry(Document):
	def validate(self):
		user = frappe.session.user
		if self.is_new() and not self.user:
			self.user = user
		if self.user != user and not (is_manager(user) and not self.is_new()) and user != "Administrator":
			frappe.throw(_("Time is recorded only for yourself"), frappe.PermissionError)
		if not frappe.get_doc("FlowTask Task", self.task).has_permission("read"):
			frappe.throw(_("You cannot track time on this task"), frappe.PermissionError)
		if self.is_running:
			self.ended_at = None
			self.minutes = 0
			others = frappe.get_all(
				"FlowTask Time Entry",
				filters={"user": self.user, "is_running": 1, "name": ["!=", self.name or ""]},
				pluck="name",
			)
			if others:
				frappe.throw(_("Another timer is already running"))
		elif self.ended_at:
			if get_datetime(self.ended_at) < get_datetime(self.started_at):
				frappe.throw(_("The end time is before the start time"))
			self.minutes = max(0, round(time_diff_in_seconds(self.ended_at, self.started_at) / 60))
		if (self.minutes or 0) > 24 * 60:
			frappe.throw(_("One entry cannot be longer than 24 hours"))

	def on_update(self):
		update_task_minutes(self.task)

	def on_trash(self):
		update_task_minutes(self.task, exclude=self.name)


def update_task_minutes(task, exclude=None):
	filters = {"task": task, "is_running": 0}
	if exclude:
		filters["name"] = ["!=", exclude]
	total = frappe.get_all("FlowTask Time Entry", filters=filters, fields=[{"SUM": "minutes", "as": "total"}])
	minutes = int((total and total[0].total) or 0)
	# a cached total, not an edit of the task: keep the task's modified time
	frappe.db.set_value("FlowTask Task", task, "actual_minutes", minutes, update_modified=False)
