# Copyright (c) 2026, ArtGlass and contributors
# For license information, please see license.txt

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import get_datetime, getdate, time_diff_in_seconds

from flowtask.permissions import can_write_task
from flowtask.realtime import publish_doc_update

DAY_MINUTES = 24 * 60


class FlowTaskTimeEntry(Document):
	def validate(self):
		user = frappe.session.user
		if self.is_new() and not self.user:
			self.user = user
		# time belongs to the person who worked it: nobody records or rewrites it for someone else
		if self.user != user and user != "Administrator":
			frappe.throw(_("Time is recorded only for yourself"), frappe.PermissionError)
		old = self.get_doc_before_save()
		# the task is checked when time is put on it; stopping or correcting your own entry
		# keeps working even after you lose access to the task. Time is work on the task: someone
		# else's assigned task takes time from its assignee, whoever gave it and managers only.
		if self.is_new() or (old and old.task != self.task):
			if not can_write_task(frappe.get_doc("FlowTask Task", self.task), user):
				frappe.throw(_("You cannot track time on this task"), frappe.PermissionError)
		if self.started_at and getdate(self.started_at) > getdate():
			frappe.throw(_("Time cannot be recorded for a future date"))
		if self.is_running:
			self.ended_at = None
			self.minutes = 0
			self.needs_review = 0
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
		if (self.minutes or 0) > DAY_MINUTES:
			just_stopped = bool(old and old.is_running and not self.is_running)
			if just_stopped:
				# a forgotten timer: keep what the server measured and ask the owner to check it
				self.needs_review = 1
			elif not (self.needs_review and old and old.minutes == self.minutes):
				frappe.throw(_("One entry cannot be longer than 24 hours"))

	def on_update(self):
		update_task_minutes(self.task)
		old = self.get_doc_before_save()
		if old and old.task and old.task != self.task:
			update_task_minutes(old.task)
		self.tell_owner()

	def on_trash(self):
		update_task_minutes(self.task, exclude=self.name)
		self.tell_owner()

	def tell_owner(self):
		"""The owner's other tabs and devices re-read their timer (F-47). Only the owner's room."""
		if self.user:
			frappe.publish_realtime("flowtask", {"kind": "timer"}, user=self.user, after_commit=True)

	def notify_update(self):
		publish_doc_update(self)


def update_task_minutes(task, exclude=None):
	filters = {"task": task, "is_running": 0}
	if exclude:
		filters["name"] = ["!=", exclude]
	total = frappe.get_all("FlowTask Time Entry", filters=filters, fields=[{"SUM": "minutes", "as": "total"}])
	minutes = int((total and total[0].total) or 0)
	# a cached total, not an edit of the task: keep the task's modified time
	frappe.db.set_value("FlowTask Task", task, "actual_minutes", minutes, update_modified=False)


def on_doctype_update():
	frappe.db.add_index("FlowTask Time Entry", ["user", "started_at"], "user_started_at")
