# Copyright (c) 2026, ArtGlass and contributors
# For license information, please see license.txt

import time

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import now_datetime

from flowtask import notify as nt
from flowtask.permissions import access_level, can_write_task, is_manager, is_staff

PRIORITY_RANK = {"Urgent": 1, "High": 2, "Medium": 3, "Low": 4, "No Priority": 5}
NO_DUE = "9999-12-31"

# Status changes developers and managers may make directly.
STAFF_TRANSITIONS = {
	"Inbox": {"To Do", "In Progress", "Waiting", "In Review", "Done", "Cancelled"},
	"To Do": {"Inbox", "In Progress", "Waiting", "In Review", "Done", "Cancelled"},
	"In Progress": {"To Do", "Waiting", "In Review", "Done", "Cancelled"},
	"Waiting": {"To Do", "In Progress", "In Review", "Done", "Cancelled"},
	"In Review": {"To Do", "In Progress", "Waiting", "Done", "Cancelled"},
	"Done": {"To Do", "In Progress", "In Review"},  # reopening
	"Cancelled": {"Inbox", "To Do"},  # restoring
}

# Fields only workflow actions may change.
SYSTEM_FIELDS = (
	"completed_on",
	"confirmed_on",
	"waiting_on",
	"reopen_requested",
	"reopen_reason",
	"actual_minutes",
	"duplicate_of",
	"status_before_waiting",
	"due_soon_notified",
	"overdue_notified",
	"rank",
	"day_order",
)
# Fields a requester may edit while the request is still in Inbox.
REQUESTER_EDITABLE = ("title", "description", "task_type", "requested_urgency")

TRACKED = {
	"status": "Status",
	"assigned_to": "Assignment",
	"priority": "Priority",
	"due_date": "Due Date",
	"project": "Project",
	"task_type": "Type",
	"title": "Title",
}
INTERNAL_ACTIVITY = {"Priority", "Project"}


class FlowTaskTask(Document):
	# ------------------------------------------------------------ lifecycle

	def before_insert(self):
		user = frappe.session.user
		lvl = access_level(user)
		if lvl == "requester" or not self.requested_by:
			# a requester's identity always comes from the session
			self.requested_by = user
		if not self.rank:
			self.rank = -time.time()

	def validate(self):
		self.title = (self.title or "").strip()
		if not self.title:
			frappe.throw(_("Title is required"))
		lvl = access_level()
		old = None if self.is_new() else self.get_doc_before_save()
		self._apply_type_rules(lvl)
		if self.is_new():
			self._validate_new(lvl)
		else:
			self._validate_changes(lvl, old)
		self._sync_state(old)
		self._validate_people()
		self._validate_parent()
		self._set_department()
		self.priority_rank = PRIORITY_RANK.get(self.priority or "No Priority", 5)
		self.due_sort = self.due_date or NO_DUE

	def after_insert(self):
		self._log("Created", to_value=self.status)
		if self.status == "Inbox" and not is_staff(self.owner):
			nt.notify(self, "new_request", nt.triage_recipients(self), actor=self.owner)
		elif self.assigned_to:
			nt.notify(self, "assigned", [self.assigned_to])
		nt.broadcast(self, extra={"event": "created"})

	def on_update(self):
		if self.flags.in_insert:
			return
		old = self.get_doc_before_save()
		if not old:
			return
		self._log_changes(old)
		self._notify_changes(old)
		removed = {old.assigned_to, *[r.user for r in old.followers]} - {
			self.assigned_to,
			*[r.user for r in self.followers],
		}
		nt.broadcast(self, extra={"event": "updated"}, also=[u for u in removed if u])

	# ------------------------------------------------------------ rules

	def _apply_type_rules(self, lvl):
		if not self.task_type:
			self.task_type = "Personal Task" if self.visibility == "Private" else "General Task"
		ttype = frappe.get_cached_value(
			"FlowTask Task Type", self.task_type, ["is_personal", "requester_can_select", "disabled"], as_dict=True
		)
		if not ttype:
			frappe.throw(_("Unknown task type: {0}").format(self.task_type))
		if ttype.is_personal:
			self.visibility = "Private"
		if lvl == "requester" and (self.visibility == "Private" or ttype.is_personal):
			frappe.throw(_("Personal tasks are only available to developers"), frappe.PermissionError)
		if (
			lvl == "requester"
			and self.has_value_changed("task_type")
			and (not ttype.requester_can_select or ttype.disabled)
		):
			frappe.throw(_("This request type cannot be selected"), frappe.PermissionError)

	def _validate_new(self, lvl):
		if lvl == "requester":
			self.status = "Inbox"
			for field in SYSTEM_FIELDS:
				if field not in ("rank",):
					self.set(field, None)
			self.archived = 0
			if not self.team:
				self.team = frappe.db.get_single_value("FlowTask Settings", "default_team")
		elif self.status not in ("Inbox", "To Do", "In Progress", "Waiting", "In Review"):
			self.status = "To Do" if self.assigned_to else "Inbox"
		if self.visibility == "Private" and not self.assigned_to:
			self.assigned_to = frappe.session.user
		if self.status == "Inbox" and self.visibility == "Private":
			self.status = "To Do"

	def _validate_changes(self, lvl, old):
		action = self.flags.flowtask_action
		user = frappe.session.user
		if not can_write_task(self, user):
			frappe.throw(_("You cannot edit this task"), frappe.PermissionError)
		if not action:
			for field in SYSTEM_FIELDS:
				if field in ("rank", "day_order") and lvl != "requester":
					continue
				if str(self.get(field) or "") != str(old.get(field) or ""):
					frappe.throw(_("{0} changes only through task actions").format(_(self.meta.get_label(field))))
		if old.requested_by != self.requested_by and not is_manager(user):
			frappe.throw(_("Only a manager can change the requester"), frappe.PermissionError)
		if old.archived != self.archived and not (is_manager(user) or action):
			frappe.throw(_("Only a manager can archive tasks"), frappe.PermissionError)
		if old.visibility != self.visibility and old.visibility == "Private" and user != old.owner:
			frappe.throw(_("Only the owner can change a personal task's visibility"), frappe.PermissionError)

		if lvl == "requester":
			changed = [f for f in REQUESTER_EDITABLE if str(self.get(f) or "") != str(old.get(f) or "")]
			if changed and (old.status != "Inbox" or action):
				frappe.throw(_("The request is already being processed and cannot be edited"), frappe.PermissionError)
			for field in ("visibility", "parent_task", "team"):
				if str(self.get(field) or "") != str(old.get(field) or ""):
					frappe.throw(_("You cannot change this field"), frappe.PermissionError)

		if old.status != self.status:
			self._check_transition(lvl, old.status, self.status, action)

	def _check_transition(self, lvl, before, after, action):
		if action in ("reply",) and before == "Waiting":
			return
		if lvl in ("manager", "developer"):
			if after not in STAFF_TRANSITIONS.get(before, set()):
				frappe.throw(_("A task cannot move from {0} to {1}").format(_(before), _(after)))
			return
		withdraw = (
			before == "Inbox"
			and after == "Cancelled"
			and frappe.db.get_single_value("FlowTask Settings", "requester_can_cancel")
		)
		if not withdraw:
			frappe.throw(_("You cannot change the status of this request"), frappe.PermissionError)

	def _sync_state(self, old):
		before = old.status if old else None
		if self.status == "Done" and before != "Done":
			self.completed_on = now_datetime()
			self.reopen_requested = 0
		elif self.status != "Done" and before == "Done":
			self.completed_on = None
			self.confirmed_on = None
			self.reopen_requested = 0
		if self.status == "Waiting":
			if not self.waiting_on:
				self.waiting_on = "Other"
			if before and before != "Waiting":
				self.status_before_waiting = before
		else:
			self.waiting_on = None
			self.status_before_waiting = None
		if self.status in ("Done", "Cancelled"):
			self.day_order = None

	def _validate_people(self):
		from flowtask.permissions import access_level as lvl_of

		if self.assigned_to and self.has_value_changed("assigned_to"):
			if self.visibility == "Private":
				if self.assigned_to != self.owner:
					frappe.throw(_("A personal task stays with its owner"))
			elif lvl_of(self.assigned_to) not in ("manager", "developer"):
				frappe.throw(_("{0} is not a developer and cannot be assigned").format(self.assigned_to))
			if not frappe.db.get_value("User", self.assigned_to, "enabled"):
				frappe.throw(_("{0} is disabled").format(self.assigned_to))
		seen = set()
		rows = []
		for row in self.followers:
			if not row.user or row.user in seen:
				continue
			if lvl_of(row.user) is None:
				frappe.throw(_("{0} has no access to FlowTask").format(row.user))
			seen.add(row.user)
			rows.append(row)
		self.followers = rows

	def _validate_parent(self):
		if not self.parent_task:
			return
		if self.parent_task == self.name:
			frappe.throw(_("A task cannot be its own parent"))
		seen, current = {self.name}, self.parent_task
		while current:
			if current in seen:
				frappe.throw(_("Parent tasks cannot form a loop"))
			seen.add(current)
			current = frappe.db.get_value("FlowTask Task", current, "parent_task")

	def _set_department(self):
		if self.department or not self.requested_by:
			return
		if frappe.db.exists("DocType", "Employee"):
			self.department = frappe.db.get_value(
				"Employee", {"user_id": self.requested_by, "status": "Active"}, "department"
			)

	# ------------------------------------------------------------ history and notifications

	def _log(self, activity_type, from_value=None, to_value=None, reason=None, internal=None):
		doc = frappe.new_doc("FlowTask Activity")
		doc.update(
			{
				"task": self.name,
				"activity_type": activity_type,
				"from_value": str(from_value)[:140] if from_value else None,
				"to_value": str(to_value)[:140] if to_value else None,
				"reason": reason,
				"is_internal": 1 if (internal if internal is not None else activity_type in INTERNAL_ACTIVITY) else 0,
			}
		)
		doc.flags.from_flowtask = True
		doc.insert()

	def _log_changes(self, old):
		reason = self.flags.status_reason
		for field, kind in TRACKED.items():
			before, after = old.get(field), self.get(field)
			if str(before or "") == str(after or ""):
				continue
			if field == "status":
				if after == "Done":
					self._log("Completed", before, after, reason)
				elif before == "Done":
					self._log("Reopened", before, after, reason or old.reopen_reason)
				else:
					self._log("Status", before, after, reason)
			else:
				self._log(kind, before, after)
		if old.archived != self.archived:
			self._log("Archived" if self.archived else "Restored", internal=True)

	def _notify_changes(self, old):
		action = self.flags.flowtask_action
		if old.assigned_to != self.assigned_to and self.assigned_to:
			nt.notify(self, "assigned", [self.assigned_to])
		if old.status == self.status or action in ("request_info", "reply", "duplicate"):
			return
		people = [self.requested_by, self.owner, *[r.user for r in self.followers]]
		if self.status == "Done":
			nt.notify(self, "completed", people)
		elif old.status == "Done":
			nt.notify(self, "reopened", [*people, self.assigned_to])
		else:
			nt.notify(self, "status", [*people, self.assigned_to], extra=self.status)

	# ------------------------------------------------------------ workflow actions

	def run_action(self, action: str, reason: str | None = None, **values):
		"""Workflow steps that set system fields. Each checks who may run it."""
		user = frappe.session.user
		staff = is_staff(user)
		is_requester = user in (self.requested_by, self.owner)
		self.flags.flowtask_action = action
		self.flags.status_reason = reason
		reason = (reason or "").strip() or None

		if action == "accept":
			self._need(staff and self.status == "Inbox")
			self.status = "In Progress" if values.get("start") else "To Do"
			self.assigned_to = values.get("assigned_to") or self.assigned_to or user
			for field in ("priority", "due_date", "project"):
				if values.get(field):
					self.set(field, values[field])
		elif action == "request_info":
			self._need(staff and self.status not in ("Done", "Cancelled"))
			if not reason:
				frappe.throw(_("Write what information you need"))
			if self.status != "Waiting":
				self.status_before_waiting = self.status
			self.status = "Waiting"
			self.waiting_on = "Requester"
		elif action == "reply":
			self._need(is_requester and self.status == "Waiting" and self.waiting_on == "Requester")
			self.status = self.status_before_waiting or "To Do"
			self.waiting_on = None
		elif action == "duplicate":
			self._need(staff and self.status not in ("Done", "Cancelled"))
			original = values.get("duplicate_of")
			if not original or original == self.name or not frappe.db.exists("FlowTask Task", original):
				frappe.throw(_("Choose the original task"))
			self.duplicate_of = original
			self.status = "Cancelled"
		elif action == "reject":
			self._need(staff and self.status not in ("Done", "Cancelled"))
			if not reason:
				frappe.throw(_("Write the reason"))
			self.status = "Cancelled"
		elif action == "complete":
			self._need(staff and self.status not in ("Done", "Cancelled"))
			self.status = "Done"
		elif action == "confirm":
			self._need(is_requester and self.status == "Done" and not self.confirmed_on)
			self.confirmed_on = now_datetime()
		elif action == "request_reopen":
			self._need(is_requester and self.status == "Done")
			if not reason:
				frappe.throw(_("Write why the task should be reopened"))
			self.reopen_requested = 1
			self.reopen_reason = reason
		elif action == "reopen":
			self._need(staff and self.status == "Done")
			self.status = values.get("status") if values.get("status") in ("To Do", "In Progress") else "To Do"
		elif action == "withdraw":
			self._need(is_requester and self.status == "Inbox")
			self.status = "Cancelled"
		elif action in ("archive", "restore"):
			self._need(is_manager(user))
			self.archived = 1 if action == "archive" else 0
		else:
			frappe.throw(_("Unknown action"))

		self.save()
		self._after_action(action, reason, values)
		return self

	def _need(self, ok):
		if not ok:
			frappe.throw(_("This action is not available for this task"), frappe.PermissionError)

	def _after_action(self, action, reason, values):
		from flowtask.api.comments import post_comment

		people = [self.requested_by, self.owner, *[r.user for r in self.followers]]
		if action == "request_info":
			self._log("Info Requested", reason=reason)
			post_comment(self, reason, notify_event=None)
			nt.notify(self, "info_requested", [self.requested_by])
		elif action == "reply":
			self._log("Replied")
			nt.notify(self, "replied", [self.assigned_to], extra=None)
		elif action == "duplicate":
			self._log("Duplicate", to_value=self.duplicate_of, reason=reason)
			original = frappe.get_doc("FlowTask Task", self.duplicate_of)
			if self.requested_by and original.has_permission("write"):
				if self.requested_by not in [r.user for r in original.followers] and self.requested_by not in (
					original.requested_by,
					original.owner,
				):
					original.append("followers", {"user": self.requested_by})
					original.save()
			nt.notify(self, "status", people, extra="Cancelled")
		elif action == "reject":
			post_comment(self, reason, notify_event=None)
		elif action == "confirm":
			self._log("Confirmed")
			nt.notify(self, "confirmed", [self.assigned_to])
		elif action == "request_reopen":
			self._log("Reopen Requested", reason=reason)
			post_comment(self, reason, notify_event=None)
			nt.notify(self, "reopen_requested", [self.assigned_to])
		nt.broadcast(self, extra={"event": "updated"})
