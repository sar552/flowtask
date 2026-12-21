# Copyright (c) 2026, ArtGlass and contributors
# For license information, please see license.txt

import time

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import now_datetime

from flowtask import notify as nt
from flowtask import freshness
from flowtask.permissions import access_level, can_work_task, can_write_task, is_manager, is_staff, works_tasks
from flowtask.realtime import publish_doc_update

PRIORITY_RANK = {"Urgent": 1, "High": 2, "Medium": 3, "Low": 4, "No Priority": 5}
# How long "Undo" after marking a task done keeps working.
UNDO_SECONDS = 600


def undo_key(task: str) -> str:
	return f"flowtask:undo-done:{task}"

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
	"request_notified",
	"rank",
	"day_order",
)
# Fields a requester may edit while the request is still in Inbox.
REQUESTER_EDITABLE = ("title", "description", "task_type", "requested_urgency")
# What a requester's new request may carry; everything else is decided by developers.
REQUESTER_INSERT = {"title", "description", "task_type", "requested_urgency"}
# Columns a requester may never change on an existing task, whatever the save path (API, REST, Desk).
REQUESTER_LOCKED = (
	"visibility",
	"parent_task",
	"team",
	"department",
	"requested_by",
	"assigned_to",
	"due_date",
	"priority",
	"project",
	"start_date",
	"estimated_minutes",
	"archived",
)

TRACKED = {
	"status": "Status",
	"assigned_to": "Assignment",
	"priority": "Priority",
	"due_date": "Due Date",
	"project": "Project",
	"task_type": "Type",
	"title": "Title",
	"visibility": "Visibility",
	"requested_by": "Requester",
	"team": "Team",
	"parent_task": "Parent",
	"start_date": "Start Date",
	"estimated_minutes": "Estimate",
	"department": "Department",
}
# shown to developers and managers only
INTERNAL_ACTIVITY = {
	"Priority",
	"Project",
	"Visibility",
	"Team",
	"Start Date",
	"Estimate",
	"Department",
	"Checklist",
	"Tags",
}


class FlowTaskTask(Document):
	# ------------------------------------------------------------ lifecycle

	def before_insert(self):
		user = frappe.session.user
		lvl = access_level(user)
		if lvl in ("requester", "worker") or not self.requested_by:
			# an employee's or a worker's identity always comes from the session
			self.requested_by = user
		if not self.rank:
			self.rank = -time.time()

	def validate(self):
		self.title = (self.title or "").strip()
		if not self.title:
			frappe.throw(_("Title is required"))
		lvl = access_level()
		old = None if self.is_new() else self.get_doc_before_save()
		if old:
			self._protect_constants(old)
			if self.flags.base_version_unknown or freshness.generic_write_without_version():
				# a write that does not say which version it edited must not wipe newer work
				freshness.check(old, self)
		self._validate_parent(lvl, old)
		self._apply_type_rules(lvl)
		if self.is_new():
			self._validate_new(lvl)
		else:
			self._validate_changes(lvl, old)
		self._sync_state(old)
		self._validate_people(lvl)
		# checked when the start date is set, so moving only the due date (calendar, bulk) is never blocked by it
		if self.start_date and self.due_date and (not old or str(old.start_date or "") != str(self.start_date)):
			if str(self.start_date) > str(self.due_date):
				frappe.throw(_("The start date is after the due date"))
		self._set_department(lvl, old)
		self.priority_rank = PRIORITY_RANK.get(self.priority or "No Priority", 5)
		self.due_sort = self.due_date or NO_DUE

	def after_insert(self):
		self._log("Created", to_value=self.status)
		if self.status == "Inbox" and not is_staff(self.owner):
			# the frontend uploads the request's files first and then calls notify_new_request;
			# a scheduled sweep catches requests whose client never came back
			if not self.flags.defer_new_request:
				self.send_new_request_notification()
		else:
			# not an employee request: nothing for the scheduler to announce later
			frappe.db.set_value("FlowTask Task", self.name, "request_notified", 1, update_modified=False)
			if self.assigned_to:
				nt.notify(self, "assigned", [self.assigned_to])
			if self.requested_by and self.requested_by not in (self.owner, self.assigned_to):
				nt.notify(self, "requested_for", [self.requested_by])
			followers = [r.user for r in self.followers]
			if followers:
				nt.notify(self, "followed", followers)
		nt.broadcast(self, extra={"event": "created"})

	def send_new_request_notification(self):
		if frappe.db.get_value("FlowTask Task", self.name, "request_notified"):
			return
		frappe.db.set_value("FlowTask Task", self.name, "request_notified", 1, update_modified=False)
		self.request_notified = 1
		nt.notify(self, "new_request", nt.triage_recipients(self), actor=self.owner)

	def on_update(self):
		if self.flags.in_insert:
			return
		old = self.get_doc_before_save()
		if not old:
			return
		self._log_changes(old)
		self._notify_changes(old)
		if old.visibility != "Private" and self.visibility == "Private":
			self._make_subtasks_private()
		removed = {old.assigned_to, *[r.user for r in old.followers]} - {
			self.assigned_to,
			*[r.user for r in self.followers],
		}
		nt.broadcast(self, extra={"event": "updated"}, also=[u for u in removed if u])

	def on_trash(self):
		# tasks are archived in everyday use; Administrator may delete one together with its history
		if frappe.session.user != "Administrator":
			frappe.throw(_("Tasks cannot be deleted. Archive the task instead."), frappe.PermissionError)
		for child in frappe.get_all("FlowTask Task", filters={"parent_task": self.name}, pluck="name"):
			frappe.db.set_value("FlowTask Task", child, "parent_task", None, update_modified=False)
		# files first, while nothing logs their removal (flowtask.files reads this flag)
		frappe.flags.flowtask_deleting_task = self.name
		try:
			_delete_files("FlowTask Task", self.name)
			for doctype in ("FlowTask Comment", "FlowTask Internal Note"):
				for row in frappe.get_all(doctype, filters={"task": self.name}, pluck="name"):
					_delete_files(doctype, row)
					frappe.db.delete(doctype, {"name": row})
		finally:
			frappe.flags.flowtask_deleting_task = None
		frappe.db.delete("FlowTask Activity", {"task": self.name})
		frappe.db.delete("FlowTask Time Entry", {"task": self.name})
		frappe.db.delete("Notification Log", {"document_type": "FlowTask Task", "document_name": self.name})

	def notify_update(self):
		publish_doc_update(self)  # no DocType-wide `list_update`: see flowtask/realtime.py

	# ------------------------------------------------------------ rules

	def _protect_constants(self, old):
		if frappe.session.user == "Administrator":
			return
		for field in ("owner", "creation"):
			if str(self.get(field) or "") != str(old.get(field) or ""):
				frappe.throw(_("{0} cannot be changed").format(_(self.meta.get_label(field) or field)), frappe.PermissionError)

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
		type_chosen = self.is_new() or self.has_value_changed("task_type")
		if type_chosen and ttype.disabled:
			frappe.throw(_("This task type is turned off"))
		if lvl == "requester" and type_chosen and not ttype.requester_can_select:
			frappe.throw(_("This request type cannot be selected"), frappe.PermissionError)

	def _validate_new(self, lvl):
		if lvl == "requester":
			# whatever the save path, a request carries only what the employee may decide
			for field in self.meta.get_valid_columns():
				if field in REQUESTER_INSERT or field in ("name", "owner", "creation", "modified", "modified_by", "rank", "requested_by", "docstatus", "idx"):
					continue
				if self.meta.get_field(field):
					self.set(field, None)
			self.set("followers", [])
			self.set("checklist", [])
			self.status = "Inbox"
			self.visibility = "Standard"
			self.archived = 0
			self.team = frappe.db.get_single_value("FlowTask Settings", "default_team")
		elif self.status not in ("Inbox", "To Do", "In Progress", "Waiting", "In Review"):
			self.status = "To Do" if self.assigned_to else "Inbox"
		elif self.parent_task and self.status == "Inbox":
			# only staff create subtasks; a step of work already planned is not an incoming request
			self.status = "To Do"
		if self.visibility == "Private" and not self.assigned_to:
			self.assigned_to = frappe.session.user
		if lvl == "worker" and not self.assigned_to:
			if self.parent_task:
				# a step of the worker's own work is theirs
				self.assigned_to = frappe.session.user
			else:
				# nobody chosen: a request, which developers triage from the Inbox like an employee's
				self.status = "Inbox"
				self.team = frappe.db.get_single_value("FlowTask Settings", "default_team")
		if self.status == "Inbox" and self.visibility == "Private":
			self.status = "To Do"
		self.assigned_by = frappe.session.user if self.assigned_to and lvl != "requester" else None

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
		if old.visibility != self.visibility:
			self._check_visibility_change(old, user)

		if lvl == "requester":
			changed = [f for f in REQUESTER_EDITABLE if str(self.get(f) or "") != str(old.get(f) or "")]
			if changed and (old.status != "Inbox" or action):
				frappe.throw(_("The request is already being processed and cannot be edited"), frappe.PermissionError)
			for field in REQUESTER_LOCKED:
				if str(self.get(field) or "") != str(old.get(field) or ""):
					frappe.throw(_("You cannot change this field"), frappe.PermissionError)
			if [r.as_dict(no_default_fields=True).get("title") for r in self.checklist] != [
				r.as_dict(no_default_fields=True).get("title") for r in old.checklist
			] or [r.done for r in self.checklist] != [r.done for r in old.checklist]:
				frappe.throw(_("You cannot change this field"), frappe.PermissionError)
		elif str(self.department or "") != str(old.department or "") and old.requested_by == self.requested_by:
			if not is_manager(user):
				frappe.throw(_("Department comes from the requester's employee record"), frappe.PermissionError)

		if old.status != self.status:
			self._check_transition(lvl, old.status, self.status, action)
		# who gave the task to its assignee: set by the save that names the assignee, never typed in
		if (self.assigned_to or None) != (old.assigned_to or None):
			self.assigned_by = user if self.assigned_to else None
		else:
			self.assigned_by = old.assigned_by

	def _check_visibility_change(self, old, user):
		if old.visibility == "Private":
			if user != old.owner:
				frappe.throw(_("Only the owner can change a personal task's visibility"), frappe.PermissionError)
			return
		# Standard -> Private: only the author of a task that nobody else requested
		if user != old.owner or (old.requested_by and old.requested_by != old.owner):
			frappe.throw(
				_("An employee's request stays visible to the team and managers"), frappe.PermissionError
			)
		if old.assigned_to and old.assigned_to != user:
			frappe.throw(_("The task is assigned to someone else, so it cannot become personal"))
		for row in _descendants(self.name):
			if row.owner != user or (row.assigned_to and row.assigned_to != user):
				frappe.throw(_("Subtasks that belong to other people keep this task visible"))
		self.assigned_to = old.owner

	def _make_subtasks_private(self):
		for row in _descendants(self.name):
			if row.visibility == "Private":
				continue
			child = frappe.get_doc("FlowTask Task", row.name)
			child.visibility = "Private"
			child.flags.inherited_visibility = True
			child.save()

	def _check_transition(self, lvl, before, after, action):
		if action in ("reply",) and before == "Waiting":
			return
		if action == "undo_complete" and before == "Done" and self.flags.undo_complete:
			return  # run_action checked it is the same person, within the window, back to where it was
		if lvl in ("manager", "developer", "worker"):
			if after not in STAFF_TRANSITIONS.get(before, set()):
				frappe.throw(_("A task cannot move from {0} to {1}").format(_(before), _(after)))
			# an assigned task is moved along by its assignee; the giver and managers may still
			# cancel it or take a cancellation back
			if "Cancelled" not in (before, after) and not can_work_task(self):
				assignee = frappe.db.get_value("FlowTask Task", self.name, "assigned_to")
				frappe.throw(
					_("Only {0} can change the status of this task").format(frappe.utils.get_fullname(assignee)),
					frappe.PermissionError,
				)
			user = frappe.session.user
			if (
				after == "Cancelled"
				and action not in ("reject", "duplicate", "withdraw")
				and self.requested_by
				and self.requested_by != user
				and not (self.flags.status_reason or "").strip()
			):
				frappe.throw(_("Write why the task is cancelled"), title=_("Reason needed"))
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
			if old:
				# "Undo" on the toast puts the task back exactly where it was, Waiting included,
				# which the normal Done -> ... transitions do not allow
				frappe.cache.set_value(
					undo_key(self.name),
					{
						"user": frappe.session.user,
						"status": before,
						"waiting_on": old.waiting_on,
						"status_before_waiting": old.status_before_waiting,
					},
					expires_in_sec=UNDO_SECONDS,
				)
		elif self.status != "Done" and before == "Done":
			self.completed_on = None
			self.confirmed_on = None
			self.reopen_requested = 0
		undo = self.flags.undo_complete
		if self.status == "Waiting" and undo:
			self.waiting_on = undo.get("waiting_on") or "Other"
			self.status_before_waiting = undo.get("status_before_waiting")
		elif self.status == "Waiting":
			if not self.waiting_on:
				self.waiting_on = "Other"
			if before and before != "Waiting":
				self.status_before_waiting = before
		else:
			self.waiting_on = None
			self.status_before_waiting = None
		if self.status in ("Done", "Cancelled"):
			self.day_order = None
		# a new due date, or a reopened task, deserves fresh reminders
		if old and (
			str(old.due_date or "") != str(self.due_date or "")
			or (old.status in ("Done", "Cancelled") and self.status not in ("Done", "Cancelled"))
		):
			self.due_soon_notified = None
			self.overdue_notified = None

	def _validate_people(self, lvl):
		from flowtask.permissions import user_teams

		if self.assigned_to and self.has_value_changed("assigned_to"):
			if self.visibility == "Private":
				if self.assigned_to != (self.owner or frappe.session.user):
					frappe.throw(_("A personal task stays with its owner"))
			else:
				target = access_level(self.assigned_to)
				if target not in ("manager", "developer", "worker"):
					frappe.throw(_("{0} is not a developer and cannot be assigned").format(self.assigned_to))
				if self.team and target == "developer" and self.team not in user_teams(self.assigned_to):
					frappe.throw(
						_("{0} is not in the team {1}. Choose someone from the team.").format(
							frappe.utils.get_fullname(self.assigned_to), self.team
						)
					)
			if not frappe.db.get_value("User", self.assigned_to, "enabled"):
				frappe.throw(_("{0} is disabled").format(self.assigned_to))
		seen = set()
		rows = []
		for row in self.followers:
			if not row.user or row.user in seen:
				continue
			if access_level(row.user) is None:
				frappe.throw(_("{0} has no access to FlowTask").format(row.user))
			seen.add(row.user)
			rows.append(row)
		self.followers = rows
		if lvl == "requester":
			# a follower can read the task: an employee does not share it with other people (F-52)
			old = None if self.is_new() else self.get_doc_before_save()
			before = {r.user for r in old.followers} if old else set()
			if ({r.user for r in self.followers} ^ before) - {frappe.session.user}:
				frappe.throw(_("Only developers and managers can add or remove followers"), frappe.PermissionError)

	def _validate_parent(self, lvl, old):
		if not self.parent_task:
			return
		if lvl == "requester":
			if self.is_new() or str(old.parent_task or "") != str(self.parent_task or ""):
				self.parent_task = None if self.is_new() else old.parent_task
			return
		if self.parent_task == self.name:
			frappe.throw(_("A task cannot be its own parent"))
		changed = self.is_new() or str(old.parent_task or "") != str(self.parent_task or "")
		if not frappe.db.exists("FlowTask Task", self.parent_task):
			frappe.throw(_("Task {0} not found").format(self.parent_task))
		parent = frappe.get_doc("FlowTask Task", self.parent_task)
		if changed and not parent.has_permission("read"):
			frappe.throw(_("You cannot add subtasks to this task"), frappe.PermissionError)
		seen, current = {self.name}, self.parent_task
		while current:
			if current in seen:
				frappe.throw(_("Parent tasks cannot form a loop"))
			seen.add(current)
			current = frappe.db.get_value("FlowTask Task", current, "parent_task")
		if parent.visibility == "Private" and (changed or self.flags.inherited_visibility):
			# a personal task's subtasks are personal too, and stay readable by the parent's circle
			self.visibility = "Private"
			owner = self.owner or frappe.session.user
			self.assigned_to = owner
			people = {parent.owner, *[r.user for r in parent.followers]} - {owner, None}
			current_followers = {r.user for r in self.followers}
			for user in sorted(people - current_followers):
				self.append("followers", {"user": user})

	def _set_department(self, lvl, old):
		"""The requester's department comes from HR (Employee); it is never taken from the client."""
		if old and old.requested_by == self.requested_by:
			if lvl != "manager":
				self.department = old.department
			return
		if lvl != "manager" or not self.department or old:
			self.department = None
		if not self.department and self.requested_by and frappe.db.exists("DocType", "Employee"):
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
		if (old.description or "") != (self.description or ""):
			self._log("Description", internal=False)
		before_f = {r.user for r in old.followers}
		after_f = {r.user for r in self.followers}
		if before_f != after_f:
			self._log(
				"Followers",
				from_value=", ".join(sorted(before_f - after_f)) or None,
				to_value=", ".join(sorted(after_f - before_f)) or None,
			)
		before_c = [(r.title, int(r.done or 0)) for r in old.checklist]
		after_c = [(r.title, int(r.done or 0)) for r in self.checklist]
		if before_c != after_c:
			done = sum(d for _t, d in after_c)
			self._log("Checklist", f"{sum(d for _t, d in before_c)}/{len(before_c)}", f"{done}/{len(after_c)}")
		if old.archived != self.archived:
			self._log("Archived" if self.archived else "Restored", internal=True)

	def _notify_changes(self, old):
		action = self.flags.flowtask_action
		new_assignee = self.assigned_to if old.assigned_to != self.assigned_to and self.assigned_to else None
		if new_assignee:
			nt.notify(self, "assigned", [new_assignee])
		added = {r.user for r in self.followers} - {r.user for r in old.followers}
		if added:
			nt.notify(self, "followed", sorted(added))
		if old.status == self.status or action in ("request_info", "reply", "duplicate"):
			return
		people = [self.requested_by, self.owner, *[r.user for r in self.followers]]
		# the new assignee already heard about this save through "assigned": one notification per action
		people = [u for u in people if u != new_assignee]
		assignee = [] if new_assignee else [self.assigned_to]
		if self.status == "Done":
			nt.notify(self, "completed", people)
		elif old.status == "Done":
			nt.notify(self, "reopened", [*people, *assignee])
		else:
			nt.notify(self, "status", [*people, *assignee], extra=self.status)

	# ------------------------------------------------------------ workflow actions

	def run_action(self, action: str, reason: str | None = None, **values):
		"""Workflow steps that set system fields. Each checks who may run it."""
		user = frappe.session.user
		# who does tasks (staff and workers); can_write_task and can_work_task decide which ones
		staff = works_tasks(user)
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
		elif action == "undo_complete":
			self._need(staff and self.status == "Done")
			undo = frappe.cache.get_value(undo_key(self.name))
			if not undo or undo.get("user") != user or undo.get("status") not in STAFF_TRANSITIONS:
				frappe.throw(_("This can no longer be undone"))
			self.flags.undo_complete = undo
			self.status = undo["status"]
		elif action in ("archive", "restore"):
			self._need(is_manager(user))
			self.archived = 1 if action == "archive" else 0
		else:
			frappe.throw(_("Unknown action"))

		self.save()
		if action == "undo_complete":
			frappe.cache.delete_value(undo_key(self.name))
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


def _descendants(name: str) -> list:
	"""Every subtask below a task (any depth), with the fields visibility rules need."""
	out, queue, seen = [], [name], {name}
	while queue:
		rows = frappe.get_all(
			"FlowTask Task",
			filters={"parent_task": ["in", queue]},
			fields=["name", "owner", "assigned_to", "visibility"],
		)
		queue = []
		for row in rows:
			if row.name not in seen:
				seen.add(row.name)
				out.append(row)
				queue.append(row.name)
	return out


def _delete_files(doctype: str, name: str):
	for file in frappe.get_all("File", filters={"attached_to_doctype": doctype, "attached_to_name": name}, pluck="name"):
		frappe.delete_doc("File", file, ignore_permissions=True, force=True, delete_permanently=True)


def on_doctype_update():
	"""Indexes for the permission predicate and the everyday lists (run by Frappe on migrate)."""
	frappe.db.add_index("FlowTask Task", ["owner"])
	frappe.db.add_index("FlowTask Task", ["completed_on"])
	frappe.db.add_index("FlowTask Task", ["assigned_to", "status", "archived"], "assigned_status_archived")
	frappe.db.add_index("FlowTask Task", ["requested_by", "status"], "requested_by_status")
	# child-table indexes live in their own DocType's hook: a fresh install syncs DocTypes in directory
	# order, so this hook can run before `tabFlowTask Follower` exists
