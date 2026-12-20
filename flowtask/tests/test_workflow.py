"""The 20 required FlowTask scenarios, run against real DocTypes and permission hooks.

Every test runs as a real (test) user through the whitelisted API, so the
has_permission / permission_query_conditions hooks are exercised, not bypassed.
Nothing is committed: the runner (or Frappe's test runner) rolls back.
"""

import unittest

import frappe
from frappe.utils import add_days, add_to_date, now_datetime, nowdate

from flowtask.api import comments as comments_api
from flowtask.api import tasks as tasks_api
from flowtask.api import time as time_api
from flowtask.permissions import can_read_task

DOMAIN = "test.flowtask.invalid"
REQ1 = f"ft-requester-1@{DOMAIN}"
REQ2 = f"ft-requester-2@{DOMAIN}"
DEV1 = f"ft-developer-1@{DOMAIN}"
DEV2 = f"ft-developer-2@{DOMAIN}"
MGR = f"ft-manager@{DOMAIN}"


def make_user(email: str, role: str):
	if not frappe.db.exists("User", email):
		frappe.get_doc(
			{
				"doctype": "User",
				"email": email,
				"first_name": email.split("@")[0].replace("-", " ").title(),
				"send_welcome_email": 0,
				"enabled": 1,
			}
		).insert(ignore_permissions=True)
	user = frappe.get_doc("User", email)
	if role not in [r.role for r in user.roles]:
		user.flags.ignore_permissions = True
		user.add_roles(role)


def as_user(user: str):
	frappe.set_user(user)
	frappe.local.flowtask_perm_cache = {}


class FlowTaskScenarioTest(unittest.TestCase):
	created_files: list[str] = []

	@classmethod
	def setUpClass(cls):
		frappe.set_user("Administrator")
		for email, role in (
			(REQ1, "FlowTask Requester"),
			(REQ2, "FlowTask Requester"),
			(DEV1, "FlowTask Developer"),
			(DEV2, "FlowTask Developer"),
			(MGR, "FlowTask Manager"),
		):
			make_user(email, role)
		settings = frappe.get_single("FlowTask Settings")
		settings.default_assignee = DEV1
		settings.default_team = None
		settings.save()
		cls.state = {}

	@classmethod
	def tearDownClass(cls):
		frappe.set_user("Administrator")
		for name in cls.created_files:
			if frappe.db.exists("File", name):
				frappe.delete_doc("File", name, ignore_permissions=True, force=True)

	def tearDown(self):
		as_user("Administrator")

	# helpers -------------------------------------------------------------
	def task(self) -> str:
		return self.state["task"]

	def notifications(self, task: str, user: str | None = None) -> list[dict]:
		filters = {"document_type": "FlowTask Task", "document_name": task}
		if user:
			filters["for_user"] = user
		return frappe.get_all("Notification Log", filters=filters, fields=["for_user", "from_user", "subject"])

	def attach(self, doctype: str, name: str, filename: str) -> str:
		file = frappe.get_doc(
			{
				"doctype": "File",
				"file_name": filename,
				"content": b"flowtask test attachment",
				"attached_to_doctype": doctype,
				"attached_to_name": name,
				"is_private": 1,
			}
		)
		file.insert()
		self.created_files.append(file.name)
		return file.name

	# 1-10: one request from submission to reopening --------------------------
	def test_01_employee_creates_task(self):
		as_user(REQ1)
		task = tasks_api.create_task(
			{"title": "Invoice submission fails", "task_type": "Bug", "requested_urgency": "High", "priority": "Urgent", "requested_by": DEV2}
		)
		self.state["task"] = task["name"]
		self.assertRegex(task["name"], r"^FT-\d{5}$")
		self.assertEqual(task["status"], "Inbox")
		self.assertEqual(task["requested_by"], REQ1, "identity comes from the session, not the payload")
		doc = frappe.get_doc("FlowTask Task", task["name"])
		self.assertIn(doc.priority, (None, "", "No Priority"), "a requester cannot set the internal priority")
		self.assertEqual(doc.requested_urgency, "High")

	def test_02_developer_receives_task(self):
		as_user(DEV1)
		inbox = tasks_api.list_tasks(view="inbox", page_length=200)
		self.assertIn(self.task(), [t["name"] for t in inbox["tasks"]])
		self.assertTrue(self.notifications(self.task(), DEV1), "the configured developer is notified")
		self.assertFalse(self.notifications(self.task(), REQ1), "no notification for one's own action")

	def test_03_developer_accepts_and_assigns(self):
		as_user(DEV1)
		task = tasks_api.task_action(self.task(), "accept", values={"assigned_to": DEV2})
		self.assertEqual(task["status"], "To Do")
		self.assertEqual(task["assigned_to"], DEV2)
		self.assertTrue(self.notifications(self.task(), DEV2), "the new assignee is notified")

	def test_04_developer_changes_priority(self):
		as_user(DEV2)
		task = tasks_api.update_task(self.task(), {"priority": "High"})
		self.assertEqual(task["priority"], "High")
		self.assertEqual(frappe.db.get_value("FlowTask Task", self.task(), "priority_rank"), 2)
		as_user(REQ1)
		with self.assertRaises(frappe.PermissionError):
			tasks_api.update_task(self.task(), {"priority": "Low"})
		self.assertEqual(frappe.db.get_value("FlowTask Task", self.task(), "priority"), "High")

	def test_05_developer_requests_clarification(self):
		as_user(DEV2)
		task = tasks_api.task_action(self.task(), "request_info", reason="Which invoice number fails?")
		self.assertEqual(task["status"], "Waiting")
		self.assertEqual(task["waiting_on"], "Requester")
		self.assertTrue([n for n in self.notifications(self.task(), REQ1)], "the requester is asked")

	def test_06_employee_replies_with_attachment(self):
		as_user(REQ1)
		comment = comments_api.add_comment(self.task(), "Invoice ACC-SINV-0042, screenshot attached.")
		self.state["comment"] = comment["name"]
		self.state["comment_file"] = self.attach("FlowTask Comment", comment["name"], "screenshot.txt")
		doc = frappe.get_doc("FlowTask Task", self.task())
		self.assertEqual(doc.status, "To Do", "the reply returns the task to its previous status")
		self.assertFalse(doc.waiting_on)
		items = comments_api.timeline(self.task())["items"]
		mine = [i for i in items if i["name"] == comment["name"]]
		self.assertEqual(len(mine[0]["files"]), 1)

	def test_07_developer_completes(self):
		as_user(DEV2)
		task = tasks_api.task_action(self.task(), "complete")
		self.assertEqual(task["status"], "Done")
		self.assertTrue(task["completed_on"])
		self.state["completed_on"] = task["completed_on"]

	def test_08_employee_confirms(self):
		as_user(REQ1)
		task = tasks_api.task_action(self.task(), "confirm")
		self.assertTrue(task["confirmed_on"])

	def test_09_employee_requests_reopening(self):
		as_user(REQ1)
		task = tasks_api.task_action(self.task(), "request_reopen", reason="It fails again for credit notes")
		self.assertEqual(task["reopen_requested"], 1)
		self.assertTrue(self.notifications(self.task(), DEV2))

	def test_10_developer_reopens(self):
		as_user(DEV2)
		task = tasks_api.task_action(self.task(), "reopen", values={"status": "In Progress"})
		self.assertEqual(task["status"], "In Progress")
		self.assertFalse(task["completed_on"])
		history = frappe.get_all("FlowTask Activity", filters={"task": self.task()}, pluck="activity_type")
		for kind in ("Created", "Completed", "Confirmed", "Reopen Requested", "Reopened"):
			self.assertIn(kind, history, f"history keeps the {kind} step")

	# 11-16: privacy --------------------------------------------------------------
	def test_11_employee_cannot_see_other_employees_task(self):
		as_user(REQ2)
		# a hidden task answers exactly like a missing one: nothing tells REQ2 it exists
		with self.assertRaises(frappe.DoesNotExistError):
			tasks_api.get_task(self.task())
		self.assertNotIn(self.task(), [t["name"] for t in tasks_api.list_tasks(view="all", page_length=200)["tasks"]])
		self.assertFalse(tasks_api.search(self.task()))
		with self.assertRaises(frappe.DoesNotExistError):
			comments_api.timeline(self.task())

	def test_12_employee_cannot_see_internal_notes(self):
		as_user(DEV2)
		note = comments_api.add_comment(self.task(), "Root cause: rounding in tax template", internal=1)
		as_user(REQ1)
		items = comments_api.timeline(self.task())["items"]
		self.assertNotIn(note["name"], [i["name"] for i in items])
		self.assertFalse([i for i in items if i["kind"] == "note"])
		with self.assertRaises(frappe.PermissionError):
			frappe.get_list("FlowTask Internal Note", filters={"task": self.task()})
		self.assertFalse(frappe.get_doc("FlowTask Internal Note", note["name"]).has_permission("read"))
		with self.assertRaises(frappe.PermissionError):
			comments_api.add_comment(self.task(), "sneaky", internal=1)
		feed = comments_api.activity_feed()["items"]
		self.assertFalse([i for i in feed if i["kind"] == "note"])

	def test_13_private_attachment_needs_task_access(self):
		as_user(DEV2)
		file_name = self.attach("FlowTask Task", self.task(), "server-log.txt")
		file = frappe.get_doc("File", file_name)
		self.assertTrue(frappe.has_permission("File", "read", doc=file, user=REQ1))
		self.assertFalse(frappe.has_permission("File", "read", doc=file, user=REQ2))
		comment_file = frappe.get_doc("File", self.state["comment_file"])
		self.assertFalse(frappe.has_permission("File", "read", doc=comment_file, user=REQ2))

	def test_14_personal_tasks_stay_private(self):
		as_user(DEV1)
		personal = tasks_api.create_task({"title": "Check server backup", "visibility": "Private", "task_type": "Personal Task"})
		doc = frappe.get_doc("FlowTask Task", personal["name"])
		for user in (DEV2, MGR, REQ1):
			self.assertFalse(can_read_task(doc, user), f"{user} must not read a personal task")
		as_user(MGR)
		self.assertNotIn(personal["name"], [t["name"] for t in tasks_api.list_tasks(view="all", page_length=200)["tasks"]])
		with self.assertRaises(frappe.DoesNotExistError):
			tasks_api.get_task(personal["name"])

	def test_15_status_changes_are_recorded(self):
		rows = frappe.get_all(
			"FlowTask Activity",
			filters={"task": self.task(), "activity_type": "Status"},
			fields=["from_value", "to_value", "owner", "creation"],
			order_by="creation asc",
		)
		pairs = [(r.from_value, r.to_value) for r in rows]
		self.assertIn(("Inbox", "To Do"), pairs)
		self.assertIn(("To Do", "Waiting"), pairs)
		self.assertIn(("Waiting", "To Do"), pairs)
		self.assertTrue(all(r.owner and r.creation for r in rows))
		# history is written only by the task itself
		with self.assertRaises(frappe.PermissionError):
			frappe.get_doc({"doctype": "FlowTask Activity", "task": self.task(), "activity_type": "Status", "to_value": "Done"}).insert()

	def test_16_notifications_only_for_authorized_users(self):
		logs = self.notifications(self.task())
		self.assertTrue(logs)
		doc = frappe.get_doc("FlowTask Task", self.task())
		for log in logs:
			self.assertTrue(can_read_task(doc, log.for_user), f"{log.for_user} got a notification for a task they cannot read")
			self.assertNotEqual(log.for_user, log.from_user, "nobody is notified about their own action")
		self.assertFalse(self.notifications(self.task(), REQ2))
		note_logs = [log for log in self.notifications(self.task(), REQ1) if "internal note" in (log.subject or "").lower()]
		self.assertFalse(note_logs, "internal notes never notify requesters")
		# with nobody configured, a new request pages FlowTask role holders, never every System Manager
		from flowtask.notify import triage_recipients

		frappe.db.set_single_value("FlowTask Settings", "default_assignee", None)
		frappe.clear_document_cache("FlowTask Settings", "FlowTask Settings")
		frappe.local.flowtask_perm_cache = {}
		sysadmin = frappe.get_doc({"doctype": "User", "email": "ft-sysadmin@test.flowtask.invalid", "first_name": "Sys",
			"send_welcome_email": 0}).insert(ignore_permissions=True)
		sysadmin.add_roles("System Manager")
		frappe.local.flowtask_perm_cache = {}
		recipients = triage_recipients(frappe._dict(team=None))
		self.assertIn(DEV1, recipients)
		self.assertIn(MGR, recipients)
		self.assertNotIn(sysadmin.name, recipients)
		self.assertNotIn("Administrator", recipients)
		# a user whose name differs from their email (like Administrator) still gets in-app notifications
		from flowtask.notify import in_app_channel

		in_app_channel("Administrator", doc, "comment", "ping", DEV1, "en")
		self.assertTrue(frappe.db.exists("Notification Log", {"for_user": "Administrator", "document_name": doc.name}))

	# 17-20: robustness -----------------------------------------------------------
	def test_17_timer_survives_refresh(self):
		as_user(DEV2)
		time_api.start_timer(self.task())
		frappe.local.flowtask_perm_cache = {}
		running = time_api.get_timer()["entry"]
		self.assertTrue(running and running["task"] == self.task(), "the server still knows the running timer")
		frappe.db.set_value("FlowTask Time Entry", running["name"], "started_at", add_to_date(now_datetime(), minutes=-25))
		time_api.stop_timer()
		self.assertIsNone(time_api.get_timer()["entry"])
		minutes = frappe.db.get_value("FlowTask Time Entry", running["name"], "minutes")
		self.assertTrue(24 <= minutes <= 26)
		self.assertGreaterEqual(frappe.db.get_value("FlowTask Task", self.task(), "actual_minutes"), 24)

	def test_18_simultaneous_edits_do_not_overwrite(self):
		as_user(DEV2)
		stale = frappe.db.get_value("FlowTask Task", self.task(), "modified")
		tasks_api.update_task(self.task(), {"title": "Invoice submission fails for credit notes"}, modified=str(stale))
		with self.assertRaises(frappe.TimestampMismatchError):
			tasks_api.update_task(self.task(), {"title": "Edited from an old copy"}, modified=str(stale))
		self.assertEqual(frappe.db.get_value("FlowTask Task", self.task(), "title"), "Invoice submission fails for credit notes")

	def test_19_board_move_persists(self):
		as_user(DEV1)
		a = tasks_api.create_task({"title": "Board A", "status": "To Do"})["name"]
		b = tasks_api.create_task({"title": "Board B", "status": "To Do"})["name"]
		c = tasks_api.create_task({"title": "Board C", "status": "To Do"})["name"]
		tasks_api.move_task(a, "In Progress")
		tasks_api.move_task(b, "In Progress", before=a)
		tasks_api.move_task(c, "In Progress", before=a, after=b)
		rows = frappe.get_all("FlowTask Task", filters={"name": ["in", [a, b, c]]}, fields=["name", "status", "rank"])
		self.assertTrue(all(r.status == "In Progress" for r in rows))
		order = [r.name for r in sorted(rows, key=lambda r: r.rank)]
		self.assertEqual(order, [a, c, b], "the dropped card sits between its neighbours after a reload")

	def test_19b_tasks_without_due_date_are_never_overdue(self):
		as_user(DEV1)
		undated = tasks_api.create_task({"title": "No due date", "assigned_to": DEV1, "status": "To Do"})["name"]
		late = tasks_api.create_task({"title": "Late", "assigned_to": DEV1, "status": "To Do", "due_date": add_days(nowdate(), -3)})["name"]
		overdue = [t["name"] for t in tasks_api.list_tasks(view="overdue", page_length=200)["tasks"]]
		today = [t["name"] for t in tasks_api.list_tasks(view="today", page_length=200)["tasks"]]
		self.assertIn(late, overdue)
		self.assertNotIn(undated, overdue)
		self.assertNotIn(undated, today)
		filtered = [t["name"] for t in tasks_api.list_tasks(view="all", filters={"overdue": True}, page_length=200)["tasks"]]
		self.assertNotIn(undated, filtered)
		counts = tasks_api.counts()
		self.assertEqual(counts["overdue"], len(overdue))
		from flowtask.reminders import send_due_reminders

		send_due_reminders()
		self.assertFalse(frappe.db.get_value("FlowTask Task", undated, "overdue_notified"))
		self.assertTrue(frappe.db.get_value("FlowTask Task", late, "overdue_notified"))

	def test_21_department_report_counts_employee_requests_only(self):
		from flowtask.api import reports

		as_user(REQ1)
		mine = tasks_api.create_task({"title": "Report check: employee request"})["name"]
		frappe.db.set_value("FlowTask Task", mine, "department", "FT Test Dept", update_modified=False)
		as_user("Administrator")
		own = tasks_api.create_task({"title": "Report check: staff task"})["name"]
		frappe.db.set_value("FlowTask Task", own, "department", "FT Staff Dept", update_modified=False)
		depts = {r["department"]: r["count"] for r in reports.summary("today")["by_department"]}
		self.assertGreaterEqual(depts.get("FT Test Dept", 0), 1)
		self.assertNotIn("FT Staff Dept", depts, "a developer's or Administrator's own task is not an employee request")

	def test_20_direct_task_urls(self):
		from frappe.website.path_resolver import PathResolver

		from werkzeug.test import EnvironBuilder
		from werkzeug.wrappers import Request

		# route rules are matched against the request, as on a real page load
		path = f"/flowtask/task/{self.task()}"
		had_request = hasattr(frappe.local, "request")
		previous = getattr(frappe.local, "request", None)
		frappe.local.request = Request(EnvironBuilder(path=path).get_environ())
		try:
			endpoint, _renderer = PathResolver(path.lstrip("/")).resolve()
		finally:
			if had_request:
				frappe.local.request = previous
			else:
				del frappe.local.request
		self.assertEqual(endpoint, "flowtask")
		as_user(REQ1)
		self.assertEqual(tasks_api.get_task(self.task())["name"], self.task())
