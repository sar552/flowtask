"""Regression tests for the defects found by the FlowTask audit (FLOWTASK_FINAL_AUDIT.md).

Each test builds its own tasks, so a failure does not cascade into the next one.
Nothing is committed: tests/run.py refuses commits and rolls everything back.
"""

import contextlib
import io
import itertools
import os
import tempfile
import unittest
import warnings
from unittest import mock

import frappe
from frappe.utils import add_days, add_to_date, getdate, now_datetime, nowdate, strip_html

from flowtask import notify as nt
from flowtask.api import account as account_api
from flowtask.api import comments as comments_api
from flowtask.api import tasks as tasks_api
from flowtask.api import time as time_api
from flowtask.api import workspace as workspace_api
from flowtask.permissions import access_level, can_read_task, can_write_task
from flowtask.tests.test_workflow import as_user, make_user

DOMAIN = "fix.flowtask.invalid"
REQ1 = f"fx-requester-1@{DOMAIN}"
REQ2 = f"fx-requester-2@{DOMAIN}"
DEV1 = f"fx-developer-1@{DOMAIN}"
DEV2 = f"fx-developer-2@{DOMAIN}"
DEV3 = f"fx-developer-3@{DOMAIN}"
MGR = f"fx-manager@{DOMAIN}"
SYSMGR = f"fx-sysmanager@{DOMAIN}"


def make_team(name: str, members: list[str], **values) -> str:
	if frappe.db.exists("FlowTask Team", name):
		frappe.delete_doc("FlowTask Team", name, ignore_permissions=True, force=True)
	doc = frappe.get_doc({"doctype": "FlowTask Team", "team_name": name, **values})
	for user in members:
		doc.append("members", {"user": user})
	doc.insert(ignore_permissions=True)
	return doc.name


class FixBase(unittest.TestCase):
	@classmethod
	def setUpClass(cls):
		frappe.set_user("Administrator")
		for email, role in (
			(REQ1, "FlowTask Requester"),
			(REQ2, "FlowTask Requester"),
			(DEV1, "FlowTask Developer"),
			(DEV2, "FlowTask Developer"),
			(DEV3, "FlowTask Developer"),
			(MGR, "FlowTask Manager"),
			(SYSMGR, "System Manager"),
		):
			make_user(email, role)
		settings = frappe.get_single("FlowTask Settings")
		settings.default_assignee = DEV1
		settings.default_team = None
		settings.requester_can_cancel = 1
		settings.save()

	def tearDown(self):
		as_user("Administrator")

	def request(self, title="Printer does not work", user=REQ1, **values) -> dict:
		as_user(user)
		return tasks_api.create_task({"title": title, **values})

	def dev_task(self, title="Dev task", user=DEV1, **values) -> dict:
		as_user(user)
		return tasks_api.create_task({"title": title, **values})

	def doc(self, name):
		return frappe.get_doc("FlowTask Task", name)

	def notifications(self, task: str, user: str) -> list:
		return frappe.get_all(
			"Notification Log",
			filters={"document_type": "FlowTask Task", "document_name": task, "for_user": user},
			pluck="subject",
		)


class TestPrivacy(FixBase):
	def test_employee_cannot_share_a_request_with_other_people(self):
		"""F-52: a follower can read the task, so only developers and managers add or remove other people."""
		req = self.request("Share me")["name"]
		as_user(REQ1)
		with self.assertRaises(frappe.PermissionError):
			tasks_api.update_task(req, {"followers": [REQ2]})
		self.assertEqual([r.user for r in self.doc(req).followers], [])
		# the request form never sends followers; the API keeps only an employee's own fields
		self.assertEqual(tasks_api.create_task({"title": "With a friend", "followers": [REQ2]})["followers"], [])
		# a save that skips the API (Desk, REST): a new request drops them, an existing one refuses
		direct = frappe.get_doc({"doctype": "FlowTask Task", "title": "Direct", "followers": [{"user": REQ2}]}).insert()
		self.assertEqual([r.user for r in direct.followers], [])
		doc = self.doc(req)
		doc.append("followers", {"user": REQ2})
		with self.assertRaises(frappe.PermissionError):
			doc.save()
		self.assertFalse(tasks_api.get_task(req)["can"]["manage_followers"])
		self.assertEqual(workspace_api.people(q="fx", purpose="follow", task=req), [])
		# a developer still adds the employee's colleague, and the employee keeps seeing the request
		as_user(DEV1)
		self.assertTrue(tasks_api.get_task(req)["can"]["manage_followers"])
		tasks_api.update_task(req, {"followers": [REQ2]})
		self.assertEqual([r.user for r in self.doc(req).followers], [REQ2])
		# followers a developer added never block the employee's own edits
		as_user(REQ1)
		tasks_api.update_task(req, {"title": "Share me, edited"})
		self.assertEqual([r.user for r in self.doc(req).followers], [REQ2])

	# A-02 / F-01
	def test_subtask_of_personal_task_is_private(self):
		parent = self.dev_task("Personal parent", visibility="Private")
		as_user(DEV1)
		child = tasks_api.create_task({"title": "Personal child", "parent_task": parent["name"]})
		self.assertEqual(child["visibility"], "Private")
		as_user(DEV2)
		self.assertFalse(can_read_task(self.doc(child["name"]), DEV2))
		self.assertNotIn(child["name"], [t["name"] for t in tasks_api.list_tasks(view="all")["tasks"]])
		self.assertNotIn(child["name"], [t["name"] for t in tasks_api.search(q="Personal child")])
		as_user(MGR)
		self.assertNotIn(child["name"], [t["name"] for t in tasks_api.list_tasks(view="all")["tasks"]])

	def test_making_parent_private_makes_subtasks_private(self):
		parent = self.dev_task("Parent goes private")
		as_user(DEV1)
		child = tasks_api.create_task({"title": "Child follows", "parent_task": parent["name"]})
		tasks_api.update_task(parent["name"], {"visibility": "Private"})
		self.assertEqual(self.doc(child["name"]).visibility, "Private")

	def test_private_parent_with_other_peoples_subtasks_cannot_go_private(self):
		parent = self.dev_task("Shared parent")
		as_user(DEV2)
		tasks_api.create_task({"title": "Someone else's child", "parent_task": parent["name"]})
		as_user(DEV1)
		with self.assertRaises(frappe.ValidationError):
			tasks_api.update_task(parent["name"], {"visibility": "Private"})

	def test_cannot_hang_subtask_under_unreadable_task(self):
		parent = self.dev_task("Hidden parent", visibility="Private")
		as_user(DEV2)
		with self.assertRaises(frappe.PermissionError):
			tasks_api.create_task({"title": "Sneaky child", "parent_task": parent["name"]})

	# A-07 / B-01
	def test_system_manager_without_flowtask_role_has_no_access(self):
		self.request("Request a system manager must not see")
		self.assertIsNone(access_level(SYSMGR))
		as_user(SYSMGR)
		with self.assertRaises(frappe.PermissionError):
			tasks_api.list_tasks(view="all")

	def test_system_manager_is_not_staff_or_triaged(self):
		from flowtask.permissions import staff_users

		as_user("Administrator")
		self.assertNotIn(SYSMGR, staff_users())
		as_user(DEV1)
		names = [p["name"] for p in workspace_api.people(purpose="assign", limit=50)]
		self.assertNotIn(SYSMGR, names)
		names = [p["name"] for p in workspace_api.people(q="fx-", purpose="follow", limit=50)]
		self.assertNotIn(SYSMGR, names)

	def test_administrator_keeps_framework_access(self):
		self.assertEqual(access_level("Administrator"), "manager")

	# A-09 / B-03
	def test_requester_cannot_change_department_through_rest_save(self):
		task = self.request("Department guard")
		as_user(REQ1)
		doc = self.doc(task["name"])
		doc.department = "HACK"
		with self.assertRaises(frappe.PermissionError):
			doc.save()

	def test_nobody_rewrites_owner_or_creation(self):
		task = self.request("Owner guard")
		as_user(DEV1)
		doc = self.doc(task["name"])
		doc.owner = DEV1
		with self.assertRaises((frappe.PermissionError, frappe.ValidationError)):
			doc.save()
		doc = self.doc(task["name"])
		doc.creation = "2020-01-01 00:00:00"
		with self.assertRaises((frappe.PermissionError, frappe.ValidationError)):
			doc.save()
		self.assertNotEqual(str(self.doc(task["name"]).creation)[:4], "2020")

	def test_requester_insert_keeps_only_request_fields(self):
		as_user(DEV1)
		other = tasks_api.create_task({"title": "Someone's task"})
		as_user(REQ1)
		doc = frappe.get_doc(
			{
				"doctype": "FlowTask Task",
				"title": "REST insert",
				"priority": "Urgent",
				"assigned_to": DEV2,
				"due_date": nowdate(),
				"estimated_minutes": 999,
				"department": "HACK",
				"parent_task": other["name"],
				"followers": [{"user": DEV2}],
			}
		)
		doc.insert()
		doc = self.doc(doc.name)
		self.assertIn(doc.priority, (None, "", "No Priority"))
		self.assertFalse(doc.assigned_to)
		self.assertFalse(doc.due_date)
		self.assertFalse(doc.estimated_minutes)
		self.assertNotEqual(doc.department, "HACK")
		self.assertFalse(doc.parent_task)
		self.assertEqual(doc.followers, [])

	def test_department_follows_requested_by(self):
		task = self.request("Department refresh")
		as_user("Administrator")
		frappe.db.set_value("FlowTask Task", task["name"], "department", "Old Dept", update_modified=False)
		as_user(MGR)
		doc = self.doc(task["name"])
		doc.requested_by = REQ2
		doc.save()
		self.assertNotEqual(self.doc(task["name"]).department, "Old Dept")

	# A-10 / B-04
	def test_assignee_cannot_make_employee_request_private(self):
		task = self.request("Do not hide me")
		as_user(DEV1)
		tasks_api.task_action(task["name"], "accept")
		with self.assertRaises(frappe.PermissionError):
			tasks_api.update_task(task["name"], {"visibility": "Private"})
		self.assertEqual(self.doc(task["name"]).visibility, "Standard")

	def test_visibility_change_is_logged(self):
		task = self.dev_task("Visibility history")
		as_user(DEV1)
		tasks_api.update_task(task["name"], {"visibility": "Private"})
		types = frappe.get_all("FlowTask Activity", filters={"task": task["name"]}, pluck="activity_type")
		self.assertIn("Visibility", types)

	# B-07
	def test_follower_developer_from_other_team_cannot_edit(self):
		team = make_team("FX Team A", [DEV1])
		as_user(MGR)
		task = tasks_api.create_task({"title": "Team A work", "team": team, "assigned_to": DEV1})
		as_user(MGR)
		tasks_api.update_task(task["name"], {"followers": [DEV3]})
		as_user(DEV3)
		self.assertTrue(can_read_task(self.doc(task["name"]), DEV3))
		self.assertFalse(can_write_task(self.doc(task["name"]), DEV3))
		with self.assertRaises(frappe.PermissionError):
			tasks_api.update_task(task["name"], {"priority": "Urgent"})

	def test_assignment_stays_inside_the_team(self):
		team = make_team("FX Team B", [DEV1])
		as_user(MGR)
		task = tasks_api.create_task({"title": "Team B work", "team": team})
		as_user(DEV1)
		with self.assertRaises(frappe.ValidationError):
			tasks_api.update_task(task["name"], {"assigned_to": DEV3})
		names = [p["name"] for p in workspace_api.people(purpose="assign", task=task["name"], limit=50)]
		self.assertIn(DEV1, names)
		self.assertNotIn(DEV3, names)

	# B-22
	def test_disabled_team_grants_no_access(self):
		team = make_team("FX Team Off", [DEV3], disabled=1)
		as_user(MGR)
		task = tasks_api.create_task({"title": "Disabled team work", "team": team})
		self.assertFalse(can_read_task(self.doc(task["name"]), DEV3))

	# B-24
	def test_members_only_project_info_is_hidden(self):
		as_user(MGR)
		from flowtask.api.workspace import save_project

		project = save_project({"project_name": "FX Secret Project", "visibility": "Members", "members": [MGR]})
		task = tasks_api.create_task({"title": "Task in secret project", "project": project["name"]})
		as_user(DEV2)
		data = tasks_api.get_task(task["name"])
		self.assertIsNone(data["project_info"])

	def test_requester_people_search_needs_a_query(self):
		as_user(REQ1)
		self.assertEqual(workspace_api.people(q="", purpose="follow"), [])

	def test_not_found_and_forbidden_look_the_same(self):
		task = self.dev_task("Hidden from requester", visibility="Private")
		as_user(REQ2)
		with self.assertRaises(frappe.DoesNotExistError):
			tasks_api.get_task(task["name"])
		with self.assertRaises(frappe.DoesNotExistError):
			tasks_api.get_task("FT-99999")

	# B-34
	def test_team_visible_project_is_limited_to_the_team(self):
		team = make_team("FX Team P", [DEV1])
		as_user(MGR)
		from flowtask.api.workspace import list_projects, save_project

		project = save_project({"project_name": "FX Team Project", "visibility": "Team", "team": team})
		as_user(DEV3)
		self.assertNotIn(project["name"], [p.name for p in list_projects()])
		as_user(DEV1)
		self.assertIn(project["name"], [p.name for p in list_projects()])

	def test_staff_cannot_pick_disabled_type_for_new_task(self):
		as_user("Administrator")
		frappe.db.set_value("FlowTask Task Type", "Research", "disabled", 1)
		try:
			as_user(DEV1)
			with self.assertRaises(frappe.ValidationError):
				tasks_api.create_task({"title": "Old type", "task_type": "Research"})
		finally:
			as_user("Administrator")
			frappe.db.set_value("FlowTask Task Type", "Research", "disabled", 0)
			frappe.clear_cache(doctype="FlowTask Task Type")


class TestSession(FixBase):
	"""F-16: after signing in again in another tab, the page picks up the new session."""

	def test_signed_in_user_gets_a_fresh_token_for_their_own_session(self):
		from flowtask.api import account as account_api

		as_user(DEV1)
		info = account_api.session_token()
		self.assertEqual(info["user"], DEV1)
		self.assertTrue(info["csrf_token"])
		self.assertEqual(info["csrf_token"], frappe.local.session.data.csrf_token)

	def test_a_signed_out_browser_gets_nothing(self):
		from flowtask.api import account as account_api

		frappe.set_user("Guest")
		with self.assertRaises(frappe.PermissionError):
			account_api.session_token()


class TestTime(FixBase):
	"""A-04 (timer over 24 h), A-15 / B-23 (time entry validation and totals)."""

	def capture_timer_events(self, run):
		"""The timer messages one request would send after commit (Frappe drops exact repeats).
		Each run starts an empty queue, as each real request does."""
		from frappe.realtime import get_user_room

		if hasattr(frappe.local, "_realtime_log"):
			frappe.local._realtime_log.clear()
		run()
		rooms = {get_user_room(u): u for u in (DEV1, DEV2, REQ1, MGR)}
		return [
			rooms.get(room, room)
			for event, message, room in getattr(frappe.local, "_realtime_log", [])
			if event == "flowtask" and message.get("kind") == "timer"
		]

	def test_timer_changes_reach_the_owners_other_tabs_only(self):
		"""F-47: start, stop and manual entries tell the owner's other tabs and devices, nobody else."""
		task = self.dev_task("Two tabs")["name"]
		as_user(DEV1)
		self.assertEqual(self.capture_timer_events(lambda: time_api.start_timer(task)), [DEV1])
		self.assertEqual(self.capture_timer_events(time_api.stop_timer), [DEV1])
		self.assertEqual(self.capture_timer_events(lambda: time_api.add_entry(task, 5)), [DEV1])

	def running(self, user):
		return frappe.get_all("FlowTask Time Entry", filters={"user": user, "is_running": 1}, pluck="name")

	def age_timer(self, entry, hours):
		frappe.db.set_value("FlowTask Time Entry", entry, "started_at", add_to_date(now_datetime(), hours=-hours))

	def test_timer_over_a_day_still_stops_and_is_flagged(self):
		task = self.dev_task("Long timer")["name"]
		time_api.start_timer(task)
		entry = self.running(DEV1)[0]
		self.age_timer(entry, 25)
		result = time_api.stop_timer()
		self.assertIsNone(result["entry"])
		self.assertFalse(self.running(DEV1))
		saved = frappe.get_doc("FlowTask Time Entry", entry)
		self.assertTrue(saved.needs_review, "a 25 h entry must ask for review")
		self.assertGreaterEqual(saved.minutes, 25 * 60 - 1, "the measured time is kept, not cut")
		self.assertEqual(time_api.get_timer()["review"][0]["name"], entry)

	def test_starting_another_timer_is_not_blocked_by_a_forgotten_one(self):
		first = self.dev_task("Forgotten")["name"]
		second = self.dev_task("Next")["name"]
		time_api.start_timer(first)
		self.age_timer(self.running(DEV1)[0], 30)
		time_api.start_timer(second)
		running = frappe.get_all("FlowTask Time Entry", filters={"user": DEV1, "is_running": 1}, pluck="task")
		self.assertEqual(running, [second])

	def test_flagged_entry_can_be_corrected(self):
		task = self.dev_task("Correct me")["name"]
		time_api.start_timer(task)
		entry = self.running(DEV1)[0]
		self.age_timer(entry, 40)
		time_api.stop_timer()
		time_api.update_entry(entry, minutes=90)
		saved = frappe.get_doc("FlowTask Time Entry", entry)
		self.assertEqual(saved.minutes, 90)
		self.assertFalse(saved.needs_review)
		self.assertEqual(self.doc(task).actual_minutes, 90)
		self.assertFalse(time_api.get_timer()["review"])

	def test_timer_stops_after_losing_access_to_the_task(self):
		task = self.dev_task("Shared at first", user=DEV1)["name"]
		as_user(DEV2)
		time_api.start_timer(task)
		frappe.db.set_value("FlowTask Task", task, {"visibility": "Private", "assigned_to": DEV1})
		self.assertFalse(can_read_task(self.doc(task), DEV2))
		as_user(DEV2)
		time_api.stop_timer()
		self.assertFalse(self.running(DEV2))

	def test_future_manual_entry_is_refused(self):
		task = self.dev_task("Future")["name"]
		with self.assertRaises(frappe.ValidationError):
			time_api.add_entry(task, 10, date=add_days(nowdate(), 1))
		time_api.add_entry(task, 10, date=nowdate())

	def test_manual_entry_still_limited_to_a_day(self):
		task = self.dev_task("Too long")["name"]
		with self.assertRaises(frappe.ValidationError):
			time_api.add_entry(task, 24 * 60 + 1)

	def test_moving_an_entry_updates_both_tasks(self):
		a = self.dev_task("From")["name"]
		b = self.dev_task("To")["name"]
		entry = time_api.add_entry(a, 30)["name"]
		time_api.update_entry(entry, task=b)
		self.assertEqual(self.doc(a).actual_minutes, 0)
		self.assertEqual(self.doc(b).actual_minutes, 30)

	def test_manager_cannot_rewrite_someone_elses_time(self):
		task = self.dev_task("Mine")["name"]
		entry = time_api.add_entry(task, 30)["name"]
		as_user(MGR)
		with self.assertRaises(frappe.PermissionError):
			time_api.update_entry(entry, minutes=300)
		with self.assertRaises(frappe.PermissionError):
			time_api.delete_entry(entry)

	def test_manual_time_next_to_a_running_timer_is_flagged(self):
		task = self.dev_task("Double count")["name"]
		time_api.start_timer(task)
		self.assertTrue(time_api.add_entry(task, 60)["overlaps_timer"])
		time_api.stop_timer()
		self.assertFalse(time_api.add_entry(task, 60)["overlaps_timer"])


def _zip_bytes() -> bytes:
	import io
	import zipfile

	buf = io.BytesIO()
	with zipfile.ZipFile(buf, "w") as z:
		z.writestr("readme.txt", "hello")
	return buf.getvalue()


PNG = bytes.fromhex(
	"89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8cfc0f01f0005000201"
	"a5f0b5ff0000000049454e44ae426082"
)


class TestFiles(FixBase):
	"""A-05 / B-15 (own upload endpoint), A-11 / B-06 (who may delete, history), A-13 (readable errors)."""

	def attach(self, task, filename, content=b"data", doctype="FlowTask Task"):
		from flowtask.api import files as files_api

		return files_api.attach(doctype, task, filename, content)

	def activity(self, task, kind):
		return frappe.get_all("FlowTask Activity", filters={"task": task, "activity_type": kind}, pluck="to_value")

	def test_requester_uploads_phone_and_archive_formats(self):
		task = self.request("Formats")["name"]
		as_user(REQ1)
		# a run-unique prefix: a real file of the same name already on disk would make Frappe rename the upload
		tag = frappe.generate_hash(length=6)
		for name, content in (
			(f"{tag} sxema.webp", b"RIFF\x00\x00\x00\x00WEBPVP8 "),
			(f"{tag} telefon rasmi.HEIC", b"\x00\x00\x00\x18ftypheic"),
			(f"{tag} arxiv.zip", _zip_bytes()),
			(f"{tag} скриншот 1.png", PNG),
			(f"{tag} hisobot.xlsx", b"PK\x03\x04xlsx"),
		):
			saved = self.attach(task, name, content)
			self.assertEqual(saved["file_name"], name)
			self.assertTrue(saved["is_private"])
		self.assertEqual(len(tasks_api.get_task(task)["attachments"]), 5)

	def test_voice_messages_and_audio_files_can_be_attached(self):
		"""A recording made in the browser (webm, or m4a on iPhone) and voice files from a phone or Telegram."""
		task = self.request("Voice")["name"]
		as_user(REQ1)
		tag = frappe.generate_hash(length=6)
		names = (f"{tag} Ovozli xabar 13-42.webm", f"{tag} telegram ovoz.ogg", f"{tag} telefon yozuvi.m4a", f"{tag} eski.mp3", f"{tag} diktofon.wav")
		for name in names:
			saved = self.attach(task, name, b"\x1aE\xdf\xa3 e2e audio")
			self.assertEqual(saved["file_name"], name)
			self.assertTrue(saved["is_private"])
		attached = {f["file_name"]: f for f in tasks_api.get_task(task)["attachments"]}
		self.assertEqual(set(attached), set(names))
		self.assertFalse(any(f["is_image"] for f in attached.values()))

	def test_dangerous_types_are_refused_with_a_clear_message(self):
		task = self.request("Bad types")["name"]
		as_user(REQ1)
		for name in ("page.html", "logo.svg", "run.exe", "noext"):
			with self.assertRaises(frappe.ValidationError) as ctx:
				self.attach(task, name, b"<script>alert(1)</script>")
			self.assertIn("cannot be attached", str(ctx.exception))

	def test_site_extension_policy_still_applies(self):
		task = self.request("Site policy")["name"]
		frappe.db.set_single_value("System Settings", "allowed_file_extensions", "PNG\nPDF")
		frappe.clear_cache()
		try:
			as_user(REQ1)
			with self.assertRaises(frappe.ValidationError):
				self.attach(task, "arxiv.zip", _zip_bytes())
			self.attach(task, "ok.png", PNG)
		finally:
			frappe.db.set_single_value("System Settings", "allowed_file_extensions", "")
			frappe.clear_cache()

	def test_broken_pdf_gets_a_readable_error(self):
		task = self.request("Broken pdf")["name"]
		as_user(REQ1)
		with self.assertRaises(frappe.ValidationError) as ctx:
			self.attach(task, "buzuq.pdf", b"%PDF-1.4\n%garbage not a pdf at all")
		self.assertNotIn("Pdf", str(ctx.exception))
		self.assertNotIn("Traceback", str(ctx.exception))

	def test_cannot_attach_to_a_task_you_cannot_see(self):
		task = self.request("Private to REQ1")["name"]
		as_user(REQ2)
		with self.assertRaises((frappe.PermissionError, frappe.DoesNotExistError)):
			self.attach(task, "x.png", PNG)
		self.assertFalse(frappe.get_all("File", filters={"attached_to_name": task}))

	def test_only_the_comment_author_attaches_to_a_comment(self):
		task = self.request("Comment files")["name"]
		as_user(REQ1)
		comment = comments_api.add_comment(task, "see screenshot")["name"]
		self.attach(comment, "shot.png", PNG, doctype="FlowTask Comment")
		as_user(DEV1)
		with self.assertRaises(frappe.PermissionError):
			self.attach(comment, "other.png", PNG, doctype="FlowTask Comment")

	def test_file_only_comment_stores_no_text(self):
		# F-28: the "Attached N files" label is shown in each reader's language, not saved in the author's
		task = self.request("Just a screenshot")["name"]
		as_user(REQ1)
		comment = comments_api.add_comment(task, "", files=1)["name"]
		self.attach(comment, "shot.png", PNG, doctype="FlowTask Comment")
		self.assertEqual(frappe.db.get_value("FlowTask Comment", comment, "content") or "", "")
		row = next(i for i in comments_api.timeline(task)["items"] if i.get("name") == comment)
		self.assertEqual(len(row["files"]), 1)

	def test_empty_comment_without_files_is_refused(self):
		task = self.request("Nothing to say")["name"]
		as_user(REQ1)
		with self.assertRaises(frappe.ValidationError):
			comments_api.add_comment(task, "   ")
		with self.assertRaises(frappe.ValidationError):
			comments_api.add_comment(task, "", internal=0, files=0)

	def test_text_of_a_comment_with_files_can_be_cleared_but_not_of_one_without(self):
		task = self.request("Edit to empty")["name"]
		as_user(REQ1)
		with_file = comments_api.add_comment(task, "see attached", files=1)["name"]
		self.attach(with_file, "shot.png", PNG, doctype="FlowTask Comment")
		comments_api.edit_comment(with_file, "")
		plain = comments_api.add_comment(task, "just words")["name"]
		with self.assertRaises(frappe.ValidationError):
			comments_api.edit_comment(plain, "")

	def test_upload_and_removal_are_in_the_task_history(self):
		task = self.request("History")["name"]
		as_user(REQ1)
		file = self.attach(task, "jurnal.pdf.txt", b"log")
		self.assertEqual(self.activity(task, "Attachment Added"), ["jurnal.pdf.txt"])
		tasks_api.remove_attachment(file["name"])
		self.assertEqual(self.activity(task, "Attachment Removed"), ["jurnal.pdf.txt"])

	def test_developer_cannot_delete_someone_elses_file(self):
		task = self.request("Evidence")["name"]
		as_user(REQ1)
		file = self.attach(task, "dalil.png", PNG)["name"]
		as_user(DEV1)  # the default assignee, who can edit the task
		self.assertTrue(can_write_task(self.doc(task), DEV1))
		with self.assertRaises(frappe.PermissionError):
			tasks_api.remove_attachment(file)
		with self.assertRaises(frappe.PermissionError):
			frappe.delete_doc("File", file)
		self.assertTrue(frappe.db.exists("File", file))

	def test_uploader_and_manager_can_delete(self):
		task = self.dev_task("Own files")["name"]
		as_user(DEV1)
		mine = self.attach(task, "mine.txt", b"1")["name"]
		tasks_api.remove_attachment(mine)
		self.assertFalse(frappe.db.exists("File", mine))
		other = self.attach(task, "other.txt", b"2")["name"]
		as_user(MGR)
		tasks_api.remove_attachment(other)
		self.assertFalse(frappe.db.exists("File", other))

	def test_task_files_say_which_are_pictures_and_who_may_delete(self):
		task = self.request("Delete hints")["name"]
		as_user(REQ1)
		self.attach(task, "rasm.png", PNG)
		self.attach(task, "telefon.heic", b"\x00\x00\x00\x18ftypheic")
		files = {f["file_name"]: f for f in tasks_api.get_task(task)["attachments"]}
		self.assertTrue(files["rasm.png"]["is_image"])
		self.assertFalse(files["telefon.heic"]["is_image"])  # browsers cannot draw HEIC
		self.assertTrue(files["rasm.png"]["can_delete"])
		as_user(DEV1)
		self.assertFalse(any(f["can_delete"] for f in tasks_api.get_task(task)["attachments"]))
		as_user(MGR)
		self.assertTrue(all(f["can_delete"] for f in tasks_api.get_task(task)["attachments"]))

	def test_browser_learns_the_upload_limits(self):
		from flowtask.api import files as files_api

		self.assertIn("zip", files_api.limits()["extensions"])
		self.assertGreater(files_api.limits()["max_size"], 0)
		# written without System Settings' own clean-up, so the case is mixed
		frappe.db.set_single_value("System Settings", "allowed_file_extensions", "PNG\npdf")
		frappe.clear_cache()
		try:
			self.assertEqual(files_api.limits()["extensions"], ["png", "pdf"])
			task = self.request("Lower-case policy")["name"]
			as_user(REQ1)
			self.attach(task, "hujjat.pdf", b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF")
		except frappe.ValidationError as e:
			self.assertNotIn("does not accept", str(e))
		finally:
			frappe.db.set_single_value("System Settings", "allowed_file_extensions", "")
			frappe.clear_cache()

	def test_requester_removes_own_file_only_before_triage(self):
		task = self.request("Triage")["name"]
		as_user(REQ1)
		first = self.attach(task, "a.png", PNG)["name"]
		second = self.attach(task, "b.png", PNG + b"2")["name"]
		tasks_api.remove_attachment(first)
		as_user(DEV1)
		tasks_api.update_task(task, {"status": "To Do"}, modified=str(self.doc(task).modified))
		as_user(REQ1)
		with self.assertRaises(frappe.PermissionError):
			tasks_api.remove_attachment(second)


class TestLists(FixBase):
	"""A-12 (archived), A-13/B-18 (bulk), A-20/B-17 (cancel reason), B-11 (board order),
	B-12 (activity paging), B-13/B-14 (tags), B-05 (realtime), B-26 (reorder)."""

	def names(self, **kwargs):
		return [t["name"] for t in tasks_api.list_tasks(page_length=200, **kwargs)["tasks"]]

	def test_archived_tasks_stay_out_of_every_list(self):
		req = self.request("Old request", due_date=None)["name"]
		as_user(DEV1)
		tasks_api.update_task(req, {"due_date": nowdate()}, modified=str(self.doc(req).modified))
		frappe.db.set_value("FlowTask Task", req, "archived", 1)
		as_user(DEV1)
		self.assertNotIn(req, self.names(view="all"))
		self.assertNotIn(req, self.names(view="all", filters={"status": ["Inbox"]}))
		self.assertNotIn(req, [r["name"] for r in tasks_api.search(req)])
		self.assertNotIn(req, [t["name"] for t in tasks_api.calendar(nowdate(), nowdate())["tasks"]])
		self.assertNotIn(req, self.names(view="all", filters={"archived": 1}), "only managers open the archive")
		as_user(REQ1)
		self.assertNotIn(req, self.names(view="requests"))
		as_user(MGR)
		self.assertIn(req, self.names(view="all", filters={"archived": 1}))

	def test_tag_filter_lists_only_tags_of_tasks_i_can_see(self):
		mine = self.dev_task("Tagged mine")["name"]
		hidden = self.dev_task("Tagged private", user=DEV2, visibility="Private")["name"]
		as_user(DEV1)
		tasks_api.set_tags(mine, add=["invoice", "urgent-fix"])
		as_user(DEV2)
		tasks_api.set_tags(hidden, add=["secret-plan"])
		as_user(DEV1)
		tags = {t["tag"]: t["count"] for t in tasks_api.tag_options()}
		self.assertGreaterEqual(tags.get("invoice", 0), 1)
		self.assertNotIn("secret-plan", tags, "a private task's tags stay private")
		self.assertEqual([t["tag"] for t in tasks_api.tag_options(q="inv")], ["invoice"])
		as_user(REQ1)
		with self.assertRaises(frappe.PermissionError):
			tasks_api.tag_options()

	def test_tag_list_uses_no_paging_arguments_frappe_17_removes(self):
		mine = self.dev_task("Tagged for paging")["name"]
		as_user(DEV1)
		tasks_api.set_tags(mine, add=["paging-check"])
		with warnings.catch_warnings(record=True) as caught:
			warnings.simplefilter("always")
			tasks_api.tag_options()
		removed = [str(w.message) for w in caught if "deprecated" in str(w.message)]
		self.assertEqual(removed, [], "frappe.get_list paging must use limit/offset")

	def test_bulk_reports_readable_errors_and_keeps_going(self):
		ok = self.dev_task("Bulk ok")["name"]
		hidden = self.dev_task("Hidden", user=DEV2, visibility="Private")["name"]
		as_user(DEV1)
		result = tasks_api.bulk_update([ok, hidden], {"priority": "High"})
		self.assertEqual(result["updated"], [ok])
		self.assertEqual(result["failed"][0]["name"], hidden)
		self.assertNotIn("Error", result["failed"][0]["error"])
		self.assertEqual(self.doc(ok).priority, "High")
		self.assertNotEqual(self.doc(hidden).priority, "High")

	def test_page_carries_the_first_screen_data(self):
		"""A-21: counters, saved views, unread count, projects and timer come with the page."""
		from flowtask.api import account as account_api
		from flowtask.api import workspace as ws
		from flowtask.www.flowtask import get_boot

		self.dev_task("Boot data", assigned_to=DEV1)
		as_user(DEV1)
		start = get_boot()["start"]
		self.assertEqual(start["counts"], tasks_api.counts())
		self.assertEqual(start["views"], account_api.saved_views())
		self.assertEqual(start["unread"], account_api.unread_count())
		self.assertEqual([p["name"] for p in start["projects"]], [p["name"] for p in ws.list_projects()])
		self.assertIn("entry", start["timer"])
		# an employee gets only what an employee's screen asks for
		as_user(REQ1)
		start = get_boot()["start"]
		self.assertEqual(sorted(start), ["counts", "unread", "views"])

	def test_board_loads_every_column_in_one_request(self):
		"""A-21: one call returns each column exactly as list_tasks would, with the same permissions."""
		inbox = self.request("Board inbox")["name"]
		todo = self.dev_task("Board todo", assigned_to=DEV1)["name"]
		secret = self.dev_task("Board secret", user=DEV2, visibility="Private")["name"]
		as_user(DEV1)
		board = tasks_api.board(filters={}, statuses=["Inbox", "To Do", "Done"])
		self.assertEqual(sorted(board["columns"]), ["Done", "Inbox", "To Do"])
		for status, column in board["columns"].items():
			alone = tasks_api.list_tasks(view="board", filters={"status": [status]}, sort="rank asc", page_length=60)
			self.assertEqual([r["name"] for r in column["tasks"]], [r["name"] for r in alone["tasks"]], status)
			self.assertEqual(column["has_more"], alone["has_more"])
		names = [r["name"] for c in board["columns"].values() for r in c["tasks"]]
		self.assertIn(inbox, names)
		self.assertIn(todo, names)
		self.assertNotIn(secret, names)
		self.assertIn(DEV1, board["users"])
		# unknown statuses are ignored, not passed to the query
		self.assertEqual(list(tasks_api.board(statuses=["Nope", "Inbox"])["columns"]), ["Inbox"])

	def test_bulk_errors_are_plain_words(self):
		"""F-51: what the toast shows is a sentence for a person, not a class name, a doctype or a field."""
		ok = self.dev_task("Bulk words")["name"]
		hidden = self.dev_task("Someone's private", user=DEV2, visibility="Private")["name"]
		stale = self.dev_task("Bulk stale")["name"]
		old = str(self.doc(stale).modified)
		frappe.db.set_value("FlowTask Task", stale, "modified", add_to_date(now_datetime(), seconds=5))
		as_user(DEV1)
		rows = {
			"missing": tasks_api.bulk_update(["FT-99999"], {"priority": "High"}),
			"hidden": tasks_api.bulk_update([hidden], {"priority": "High"}),
			"stale": tasks_api.bulk_update([stale], {"priority": "Low"}, modified={stale: old}),
		}
		messages = {k: r["failed"][0]["error"] for k, r in rows.items()}
		# a task you may not see answers exactly like a missing one (no probing of IDs)
		self.assertEqual(messages["missing"], messages["hidden"])
		self.assertEqual(messages["missing"], "This task does not exist, or you have no access to it.")
		# a value that is wrong for every row is refused once, before anything is saved
		for values in ({"project": "No such project"}, {"assigned_to": "nobody@nowhere.invalid"}):
			frappe.clear_messages()
			with self.assertRaises(frappe.ValidationError) as refused:
				tasks_api.bulk_update([ok], values)
			messages[next(iter(values))] = strip_html(str(refused.exception))
		self.assertIn("No such project", messages["project"])
		self.assertIn("nobody@nowhere.invalid", messages["assigned_to"])
		for key, text in messages.items():
			for bad in ("FlowTask", "Error", "Traceback", "[", "Insufficient Permission", "assigned_to", "Could not find"):
				self.assertNotIn(bad, text, f"{key}: {text!r}")
			self.assertTrue(text.endswith("."), f"{key}: {text!r} should be a sentence")

	def test_bulk_cancel_of_a_request_needs_a_reason(self):
		req = self.request("Cancel me")["name"]
		as_user(DEV1)
		result = tasks_api.bulk_update([req], {"status": "Cancelled"})
		self.assertEqual(result["failed"][0]["name"], req)
		self.assertEqual(self.doc(req).status, "Inbox")
		result = tasks_api.bulk_update([req], {"status": "Cancelled"}, reason="Duplicate of the printer task")
		self.assertEqual(result["updated"], [req])

	def test_bulk_skips_rows_changed_by_someone_else(self):
		task = self.dev_task("Stale")["name"]
		stale = str(self.doc(task).modified)
		frappe.db.set_value("FlowTask Task", task, "modified", add_to_date(now_datetime(), seconds=5))
		as_user(DEV1)
		result = tasks_api.bulk_update([task], {"priority": "Low"}, modified={task: stale})
		self.assertEqual(result["failed"][0]["name"], task)

	def test_dragging_a_request_to_cancelled_needs_a_reason(self):
		req = self.request("Drag cancel")["name"]
		as_user(DEV1)
		with self.assertRaises(frappe.ValidationError):
			tasks_api.move_task(req, "Cancelled")
		tasks_api.move_task(req, "Cancelled", reason="Not a software issue")
		self.assertEqual(self.doc(req).status, "Cancelled")

	def test_board_move_with_equal_neighbours_finishes(self):
		a = self.dev_task("A", status="To Do")["name"]
		b = self.dev_task("B", status="To Do")["name"]
		c = self.dev_task("C", status="To Do")["name"]
		for name in (a, b):
			frappe.db.set_value("FlowTask Task", name, "rank", 5.0, update_modified=False)
		as_user(DEV1)
		tasks_api.move_task(c, "To Do", before=a, after=a)  # same neighbour twice
		tasks_api.move_task(c, "To Do", before=a, after=b)  # neighbours with the same rank
		ranks = {n: self.doc(n).rank for n in (a, b, c)}
		self.assertTrue(ranks[a] < ranks[c] < ranks[b], ranks)

	def test_board_move_ignores_neighbours_from_another_column(self):
		a = self.dev_task("In To Do", status="To Do")["name"]
		other = self.dev_task("In Waiting", status="Waiting")["name"]
		c = self.dev_task("Mover", status="Inbox")["name"]
		frappe.db.set_value("FlowTask Task", a, "rank", 100.0, update_modified=False)
		frappe.db.set_value("FlowTask Task", other, "rank", -500.0, update_modified=False)
		as_user(DEV1)
		tasks_api.move_task(c, "To Do", before=a, after=other)
		self.assertGreater(self.doc(c).rank, 100.0)

	def test_activity_feed_paging_is_bounded(self):
		self.dev_task("Feed")
		as_user(DEV1)
		self.assertEqual(comments_api.activity_feed(start=10_000_000)["items"], [])
		first = comments_api.activity_feed(limit=1)["items"][0]
		older = comments_api.activity_feed(before=str(first["creation"]))["items"]
		self.assertTrue(all(str(i["creation"]) < str(first["creation"]) for i in older))

	def test_tags_change_by_delta_and_are_logged(self):
		task = self.dev_task("Tags")["name"]
		as_user(DEV1)
		tasks_api.set_tags(task, add=["urgent-fix"])
		as_user(DEV1)
		tasks_api.set_tags(task, add=["backend"])  # a second tab that never saw "urgent-fix"
		self.assertEqual(sorted(t for t in self.doc(task)._user_tags.split(",") if t), ["backend", "urgent-fix"])
		tasks_api.set_tags(task, remove=["urgent-fix"])
		self.assertEqual([t for t in self.doc(task)._user_tags.split(",") if t], ["backend"])
		self.assertEqual(
			len(frappe.get_all("FlowTask Activity", filters={"task": task, "activity_type": "Tags"})), 3
		)

	def test_no_doctype_wide_realtime_for_comments_notes_activity_time(self):
		sent = []
		original = frappe.publish_realtime

		def capture(event=None, message=None, *args, **kwargs):
			sent.append((event, kwargs.get("room") or kwargs.get("doctype")))

		frappe.publish_realtime = capture
		try:
			task = self.dev_task("Realtime")["name"]
			as_user(DEV1)
			comments_api.add_comment(task, "hello")
			comments_api.add_comment(task, "secret", internal=1)
			time_api.add_entry(task, 5)
		finally:
			frappe.publish_realtime = original
		self.assertFalse([s for s in sent if s[0] == "list_update"], sent)

	def test_reorder_day_touches_only_your_tasks(self):
		mine = self.dev_task("Mine today", assigned_to=DEV1)["name"]
		theirs = self.dev_task("Theirs", user=DEV1, assigned_to=DEV2)["name"]
		before = self.doc(theirs).day_order
		as_user(DEV1)
		tasks_api.reorder_day([theirs, mine])
		self.assertEqual(self.doc(mine).day_order, 1)
		self.assertEqual(self.doc(theirs).day_order, before)


class TestNotifications(FixBase):
	"""B-08 (one notification per action), B-09 (re-armed reminders), B-10 (departed default
	assignee), B-19 (delete policy), B-21 (request notified after its files), B-32 (reminder job)."""

	def setUp(self):
		for key in ("flowtask_enabled_cache", "flowtask_prefs_cache"):
			if hasattr(frappe.local, key):
				delattr(frappe.local, key)

	def test_notification_list_pages_past_the_first_page(self):
		# F-38: the panel stopped at 40 with no way to see older ones
		from flowtask.api import account as account_api

		task = self.dev_task("Paged notifications")["name"]
		as_user("Administrator")
		frappe.db.delete("Notification Log", {"for_user": DEV2})
		for i in range(3):
			frappe.get_doc(
				{
					"doctype": "Notification Log",
					"for_user": DEV2,
					"from_user": DEV1,
					"type": "Alert",
					"subject": f"Note {i}",
					"document_type": "FlowTask Task",
					"document_name": task,
				}
			).insert(ignore_permissions=True)
		as_user(DEV2)
		first = account_api.notifications(start=0, limit=2)
		self.assertEqual(len(first["items"]), 2)
		self.assertTrue(first["has_more"])
		rest = account_api.notifications(start=2, limit=2)
		self.assertEqual(len(rest["items"]), 1)
		self.assertFalse(rest["has_more"])
		self.assertFalse({r.name for r in first["items"]} & {r.name for r in rest["items"]})

	def test_accept_and_assign_tells_the_assignee_once(self):
		req = self.request("One ping")["name"]
		as_user(DEV1)
		tasks_api.task_action(req, "accept", values={"assigned_to": DEV2})
		self.assertEqual(len(self.notifications(req, DEV2)), 1, self.notifications(req, DEV2))

	def test_departed_default_assignee_is_skipped(self):
		settings = frappe.get_single("FlowTask Settings")
		settings.default_assignee = DEV3
		settings.save()
		frappe.db.set_value("User", DEV3, "enabled", 0)
		try:
			frappe.clear_document_cache("FlowTask Settings", "FlowTask Settings")
			req = self.request("Who hears this?")["name"]
			self.assertFalse(self.notifications(req, DEV3))
			self.assertTrue(self.notifications(req, DEV1), "falls through to the other developers")
		finally:
			as_user("Administrator")
			frappe.db.set_value("User", DEV3, "enabled", 1)
			settings = frappe.get_single("FlowTask Settings")
			settings.default_assignee = DEV1
			settings.save()

	def test_reminder_is_re_armed_when_the_due_date_moves(self):
		from flowtask import reminders

		task = self.dev_task("Release notes", assigned_to=DEV2, due_date=add_days(nowdate(), 1))["name"]

		def due_soon():
			return [s for s in self.notifications(task, DEV2) if s.startswith("Due soon")]

		reminders.send_due_reminders()
		self.assertEqual(len(due_soon()), 1)
		as_user(DEV1)
		tasks_api.update_task(task, {"due_date": add_days(nowdate(), 14)}, modified=str(self.doc(task).modified))
		self.assertFalse(self.doc(task).due_soon_notified)
		tasks_api.update_task(task, {"due_date": add_days(nowdate(), 1)}, modified=str(self.doc(task).modified))
		reminders.send_due_reminders()
		self.assertEqual(len(due_soon()), 2)

	def test_overdue_reaches_the_person_who_delegated(self):
		from flowtask import reminders

		task = self.dev_task("Delegated", assigned_to=DEV2)["name"]
		frappe.db.set_value("FlowTask Task", task, "due_date", add_days(nowdate(), -1))
		reminders.send_due_reminders()
		self.assertTrue([s for s in self.notifications(task, DEV1) if "overdue" in s.lower()])
		self.assertTrue([s for s in self.notifications(task, DEV2) if "overdue" in s.lower()])

	def test_tasks_of_administrator_are_reminded_too(self):
		from flowtask import reminders

		as_user("Administrator")
		task = tasks_api.create_task({"title": "Admin due", "assigned_to": "Administrator"})["name"]
		frappe.db.set_value("FlowTask Task", task, "due_date", add_days(nowdate(), 1))
		reminders.send_due_reminders()
		self.assertTrue(self.notifications(task, "Administrator"))

	def test_one_broken_task_does_not_stop_the_reminder_run(self):
		from flowtask import reminders

		first = self.dev_task("Breaks", assigned_to=DEV2)["name"]
		second = self.dev_task("Still reminded", assigned_to=DEV2)["name"]
		for name in (first, second):
			frappe.db.set_value("FlowTask Task", name, "due_date", add_days(nowdate(), -1))
		original = nt.notify

		def flaky(task, *args, **kwargs):
			if task.name == first:
				raise RuntimeError("channel down")
			return original(task, *args, **kwargs)

		nt.notify = flaky
		try:
			reminders.send_due_reminders()
		finally:
			nt.notify = original
		self.assertTrue(self.doc(second).overdue_notified)

	def test_request_with_files_is_announced_after_the_upload(self):
		from flowtask.api import files as files_api

		as_user(REQ1)
		req = tasks_api.create_task({"title": "Screenshot attached", "defer_notify": 1})["name"]
		self.assertFalse(self.notifications(req, DEV1))
		files_api.attach("FlowTask Task", req, "shot.png", PNG)
		tasks_api.notify_new_request(req)
		tasks_api.notify_new_request(req)
		self.assertEqual(len([s for s in self.notifications(req, DEV1) if "request" in s.lower()]), 1)

	def test_only_the_author_announces_their_request(self):
		as_user(REQ1)
		req = tasks_api.create_task({"title": "Mine to announce", "defer_notify": 1})["name"]
		as_user(REQ2)
		with self.assertRaises(frappe.DoesNotExistError):
			tasks_api.notify_new_request(req)

	def test_forgotten_deferred_request_is_swept(self):
		from flowtask import reminders

		as_user(REQ1)
		req = tasks_api.create_task({"title": "Client closed the tab", "defer_notify": 1})["name"]
		reminders.send_pending_requests()
		self.assertFalse(self.notifications(req, DEV1), "too fresh: the upload may still be running")
		frappe.db.set_value("FlowTask Task", req, "creation", add_to_date(now_datetime(), minutes=-10))
		reminders.send_pending_requests()
		self.assertTrue(self.notifications(req, DEV1))

	def test_email_subject_is_plain_text(self):
		sent = []
		original = frappe.sendmail
		frappe.sendmail = lambda **kwargs: sent.append(kwargs)
		frappe.db.set_single_value("FlowTask Settings", "send_email_notifications", 1)
		try:
			from flowtask.api import account as account_api

			as_user(DEV1)
			account_api.save_preferences({"email_notifications": 1})
			if hasattr(frappe.local, "flowtask_prefs_cache"):
				del frappe.local.flowtask_prefs_cache
			task = self.dev_task('Fix "A & B" report', user=DEV2, assigned_to=DEV1)["name"]
		finally:
			frappe.sendmail = original
			frappe.db.set_single_value("FlowTask Settings", "send_email_notifications", 0)
		subjects = [m["subject"] for m in sent if m.get("reference_name") == task]
		self.assertTrue(subjects, "an email was generated")
		self.assertIn('"A & B"', subjects[0])
		self.assertNotIn("&amp;", subjects[0])

	def test_disabled_users_are_not_notified(self):
		task = self.dev_task("Followers")["name"]
		frappe.db.set_value("User", DEV3, "enabled", 0)
		try:
			as_user(DEV1)
			tasks_api.update_task(task, {"followers": [DEV3]}, modified=str(self.doc(task).modified))
			self.assertFalse(self.notifications(task, DEV3))
		finally:
			frappe.db.set_value("User", DEV3, "enabled", 1)

	def test_only_administrator_deletes_a_task_and_its_records(self):
		from flowtask.api import files as files_api

		task = self.dev_task("Delete me")["name"]
		as_user(DEV1)
		comments_api.add_comment(task, "a comment")
		comments_api.add_comment(task, "a note", internal=1)
		time_api.add_entry(task, 15)
		files_api.attach("FlowTask Task", task, "file.txt", b"x")
		as_user(MGR)
		with self.assertRaises(frappe.PermissionError):
			frappe.delete_doc("FlowTask Task", task)
		as_user("Administrator")
		frappe.delete_doc("FlowTask Task", task)
		for doctype, field in (
			("FlowTask Comment", "task"),
			("FlowTask Internal Note", "task"),
			("FlowTask Activity", "task"),
			("FlowTask Time Entry", "task"),
			("File", "attached_to_name"),
		):
			self.assertFalse(frappe.get_all(doctype, filters={field: task}), doctype)


class TestMisc(FixBase):
	"""B-26 (audience, mark_read), B-14 (team and project freshness), B-13 (comment edits)."""

	def everyone(self):
		return [REQ1, REQ2, DEV1, DEV2, DEV3, MGR, SYSMGR]

	def test_realtime_audience_matches_read_access(self):
		team = make_team("FX Audience", [DEV2])
		cases = [
			self.dev_task("No team")["name"],
			self.dev_task("Team task", team=team)["name"],
			self.dev_task("Personal", visibility="Private")["name"],
			self.request("Employee request")["name"],
		]
		as_user("Administrator")
		for name in cases:
			doc = self.doc(name)
			expected = sorted(u for u in self.everyone() if can_read_task(doc, u))
			got = sorted(u for u in nt.audience(doc) if u in self.everyone())
			self.assertEqual(got, expected, name)

	def test_mark_all_read_touches_only_your_notifications(self):
		from flowtask.api import account as account_api

		req = self.request("Read me")["name"]
		as_user(DEV1)
		tasks_api.task_action(req, "accept", values={"assigned_to": DEV2})
		as_user(DEV2)
		self.assertTrue(account_api.unread_count())
		account_api.mark_read()
		self.assertEqual(account_api.unread_count(), 0)
		# DEV1 (the default assignee) heard about the new request; DEV2's "mark all" leaves it unread
		self.assertTrue(frappe.get_all("Notification Log", filters={"for_user": DEV1, "read": 0, "document_name": req}))

	def test_team_save_refuses_a_stale_copy(self):
		name = make_team("FX Fresh", [DEV1])
		stale = str(frappe.db.get_value("FlowTask Team", name, "modified"))
		as_user(MGR)
		workspace_api.save_team({"description": "first"}, name=name, modified=stale)
		with self.assertRaises(frappe.TimestampMismatchError):
			workspace_api.save_team({"description": "second"}, name=name, modified=stale)

	def test_project_save_refuses_a_stale_copy(self):
		as_user(DEV1)
		project = workspace_api.save_project({"project_name": "FX Fresh Project"})
		workspace_api.save_project({"description": "a"}, name=project["name"], modified=str(project["modified"]))
		with self.assertRaises(frappe.TimestampMismatchError):
			workspace_api.save_project({"description": "b"}, name=project["name"], modified=str(project["modified"]))

	def test_edited_comment_keeps_its_first_wording(self):
		task = self.request("Edit history")["name"]
		as_user(REQ1)
		comment = comments_api.add_comment(task, "the printer is on floor 2")["name"]
		comments_api.edit_comment(comment, "the printer is on floor 3")
		comments_api.edit_comment(comment, "the printer is on floor 4")
		doc = frappe.get_doc("FlowTask Comment", comment)
		self.assertEqual(doc.original_content, "the printer is on floor 2")
		self.assertEqual(doc.content, "the printer is on floor 4")


class TestUndoDone(FixBase):
	"""F-35: "Undo" after "Mark as done" puts the task back where it was, Waiting included."""

	def waiting_request(self, title):
		task = self.request(title)["name"]
		as_user(DEV1)
		tasks_api.task_action(task, "accept", values={"assigned_to": DEV1})
		tasks_api.task_action(task, "request_info", reason="Which printer?")
		doc = self.doc(task)
		self.assertEqual((doc.status, doc.waiting_on, doc.status_before_waiting), ("Waiting", "Requester", "To Do"))
		return task

	def test_undo_puts_a_waiting_task_back_exactly(self):
		task = self.waiting_request("Undo waiting")
		as_user(DEV1)
		tasks_api.update_task(task, {"status": "Done"})
		self.assertEqual(self.doc(task).status, "Done")
		tasks_api.task_action(task, "undo_complete")
		doc = self.doc(task)
		self.assertEqual((doc.status, doc.waiting_on, doc.status_before_waiting), ("Waiting", "Requester", "To Do"))
		self.assertFalse(doc.completed_on)

	def test_undo_after_the_complete_action(self):
		task = self.dev_task("Undo in progress")["name"]
		as_user(DEV1)
		tasks_api.update_task(task, {"status": "In Progress"})
		tasks_api.task_action(task, "complete")
		tasks_api.task_action(task, "undo_complete")
		self.assertEqual(self.doc(task).status, "In Progress")

	def test_only_the_person_who_completed_can_undo(self):
		task = self.waiting_request("Undo by someone else")
		as_user(DEV1)
		tasks_api.update_task(task, {"status": "Done"})
		as_user(MGR)
		with self.assertRaises(frappe.ValidationError):
			tasks_api.task_action(task, "undo_complete")
		self.assertEqual(self.doc(task).status, "Done")

	def test_undo_is_refused_once_the_task_has_moved_on(self):
		task = self.dev_task("Undo too late")["name"]
		as_user(DEV1)
		tasks_api.task_action(task, "complete")
		tasks_api.task_action(task, "reopen")
		# refused: the task is no longer Done (a permission-style refusal, like every unavailable action)
		with self.assertRaises((frappe.ValidationError, frappe.PermissionError)):
			tasks_api.task_action(task, "undo_complete")
		self.assertEqual(self.doc(task).status, "To Do")

	def test_undo_is_refused_when_the_window_has_passed(self):
		task = self.dev_task("Undo expired")["name"]
		as_user(DEV1)
		tasks_api.task_action(task, "complete")
		frappe.cache.delete_value(f"flowtask:undo-done:{task}")
		with self.assertRaises(frappe.ValidationError):
			tasks_api.task_action(task, "undo_complete")
		self.assertEqual(self.doc(task).status, "Done")


class TestProjectsArchive(FixBase):
	"""F-39: archived projects come as their own list, so the active list never carries them."""

	def test_archived_projects_are_listed_on_their_own(self):
		as_user(DEV1)
		live = workspace_api.save_project({"project_name": "FX Live Project"})
		old = workspace_api.save_project({"project_name": "FX Old Project"})
		workspace_api.save_project({"archived": 1}, name=old["name"], modified=str(old["modified"]))
		active = {p.name for p in workspace_api.list_projects()}
		archived = {p.name for p in workspace_api.list_projects(archived_only=1)}
		self.assertIn(live["name"], active)
		self.assertNotIn(old["name"], active)
		self.assertIn(old["name"], archived)
		self.assertNotIn(live["name"], archived)


class TestProjectFields(FixBase):
	"""Spec §21: icon, owner, team and start date are kept, and the owner is a developer or manager."""

	def test_icon_owner_team_and_start_date_are_saved(self):
		team = make_team("FX Fields Team", [DEV1, DEV2])
		as_user(DEV1)
		p = workspace_api.save_project(
			{"project_name": "FX Fields", "icon": "server", "project_owner": DEV2, "team": team, "start_date": "2026-12-01", "target_date": "2026-12-31"}
		)
		row = frappe.db.get_value("FlowTask Project", p["name"], ["icon", "project_owner", "team", "start_date"], as_dict=True)
		self.assertEqual((row.icon, row.project_owner, row.team, str(row.start_date)), ("server", DEV2, team, "2026-12-01"))

	def test_an_employee_cannot_own_a_project(self):
		as_user(DEV1)
		with self.assertRaises(frappe.ValidationError):
			workspace_api.save_project({"project_name": "FX Employee Owned", "project_owner": REQ1})

	def test_start_after_target_is_refused(self):
		as_user(DEV1)
		with self.assertRaises(frappe.ValidationError):
			workspace_api.save_project({"project_name": "FX Backwards", "start_date": "2026-12-31", "target_date": "2026-12-01"})


class TestTaskPlanning(FixBase):
	"""A task's start date cannot come after its due date."""

	def test_start_after_due_is_refused(self):
		with self.assertRaises(frappe.ValidationError):
			self.dev_task("FX starts late", due_date="2026-12-20", start_date="2026-12-25")

	def test_start_on_or_before_due_is_kept(self):
		t = self.dev_task("FX starts in time", due_date="2026-12-25", start_date="2026-12-25")
		self.assertEqual(str(frappe.db.get_value("FlowTask Task", t["name"], "start_date")), "2026-12-25")


class TestMatrixGaps(FixBase):
	"""Spec items still open after the first fix round: S07-04, S18-12, S15-13, S08-25 / S08-22."""

	def test_requests_list_includes_tasks_shared_with_the_employee(self):
		"""§7: a requester sees the tasks explicitly shared with them, not only their own requests."""
		own = self.request("FX my own request", user=REQ2)["name"]
		shared = self.request("FX shared with a colleague", user=REQ1)["name"]
		hidden = self.request("FX not shared", user=REQ1)["name"]
		as_user(DEV1)
		tasks_api.update_task(shared, {"followers": [REQ2]})
		as_user(REQ2)
		for view in ("requests", "requests_active"):
			names = {t["name"] for t in tasks_api.list_tasks(view=view, page_length=200)["tasks"]}
			self.assertIn(own, names, view)
			self.assertIn(shared, names, view)
			self.assertNotIn(hidden, names, view)
		self.assertGreaterEqual(tasks_api.counts()["requests_active"], 2)
		# a developer's "My requests" stays the requests they made
		as_user(DEV1)
		mine = {t["name"] for t in tasks_api.list_tasks(view="requests", page_length=200)["tasks"]}
		self.assertNotIn(shared, mine)

	def test_today_follows_the_users_time_zone(self):
		"""§18: "today" (Today, Overdue, counters) is the user's date, the site's only as the fallback."""
		from frappe.utils import get_datetime_in_timezone, get_system_timezone

		site_day = getdate(get_datetime_in_timezone(get_system_timezone()))
		# one of these two zones is on another calendar day than the site at any hour
		zone = next(z for z in ("Pacific/Kiritimati", "Pacific/Pago_Pago") if getdate(get_datetime_in_timezone(z)) != site_day)
		user_day = getdate(get_datetime_in_timezone(zone))
		frappe.db.set_value("User", DEV2, "time_zone", zone, update_modified=False)
		as_user(DEV2)
		self.assertEqual(tasks_api._today(), user_day)
		self.assertNotEqual(tasks_api._today(), site_day)
		as_user(DEV3)  # no zone of their own: the site's
		self.assertEqual(tasks_api._today(), site_day)

	def test_board_columns_report_their_real_totals(self):
		"""§15: a column counter is the number of tasks in the column, not the number loaded."""
		as_user(DEV1)
		from flowtask.api import workspace as ws

		project = ws.save_project({"project_name": "FX Board totals", "color": "#5b5bd6"})["name"]
		status = self.dev_task("FX board total 0", project=project)["status"]
		for i in range(1, 4):
			self.dev_task(f"FX board total {i}", project=project)
		page = tasks_api.board(view="project", project=project, statuses=[status], page_length=2)
		col = page["columns"][status]
		self.assertEqual(len(col["tasks"]), 2)
		self.assertTrue(col["has_more"])
		self.assertEqual(col["total"], 4)

	def test_panel_says_who_may_make_a_task_personal(self):
		"""§8 visibility after creation: the panel offers it only where the server allows it."""
		mine = self.dev_task("FX may go personal")["name"]
		as_user(DEV1)
		can = tasks_api.get_task(mine)["can"]
		self.assertTrue(can["make_personal"])
		self.assertFalse(can["make_standard"])
		req = self.request("FX an employee's request")["name"]
		as_user(DEV1)
		self.assertFalse(tasks_api.get_task(req)["can"]["make_personal"])
		tasks_api.update_task(mine, {"visibility": "Private"})
		can = tasks_api.get_task(mine)["can"]
		self.assertTrue(can["make_standard"])
		self.assertFalse(can["make_personal"])


class TestPreferences(FixBase):
	"""F-40: task-list columns are saved per view on the server, unknown column names dropped."""

	def test_list_columns_are_kept_per_view(self):
		from flowtask.api import account as account_api

		as_user(DEV2)
		account_api.save_preferences({"list_columns": {"all": ["type", "bogus", "due"], "inbox": ["requester"]}})
		self.assertEqual(account_api.get_preferences()["list_columns"], {"all": ["type", "due"], "inbox": ["requester"]})

	def test_an_old_flat_column_list_reads_as_nothing_chosen(self):
		from flowtask.api import account as account_api

		as_user(DEV2)
		account_api.save_preferences({"theme": "Dark"})
		frappe.db.set_value("FlowTask User Preferences", DEV2, "list_columns", '["type", "due"]', update_modified=False)
		self.assertEqual(account_api.get_preferences()["list_columns"], {})


class TestCoverage(FixBase):
	"""Paths the audit listed as having no backend test (B-16)."""

	def test_only_the_author_edits_a_comment_or_a_note(self):
		task = self.request("Comment edit check")["name"]
		as_user(REQ1)
		comment = comments_api.add_comment(task, "the printer on floor 2")["name"]
		as_user(DEV1)
		with self.assertRaises(frappe.PermissionError):
			comments_api.edit_comment(comment, "rewritten by the developer")
		note = comments_api.add_comment(task, "check the driver first", internal=1)["name"]
		as_user(DEV2)
		with self.assertRaises(frappe.PermissionError):
			comments_api.edit_comment(note, "rewritten by another developer", internal=1)
		as_user(REQ2)
		with self.assertRaises((frappe.PermissionError, frappe.DoesNotExistError)):
			comments_api.edit_comment(comment, "rewritten by a stranger")
		self.assertEqual(frappe.db.get_value("FlowTask Comment", comment, "content"), "the printer on floor 2")
		self.assertEqual(frappe.db.get_value("FlowTask Internal Note", note, "content"), "check the driver first")

	def test_saved_views_belong_to_their_owner(self):
		from flowtask.api import account as account_api

		as_user(DEV1)
		view = account_api.save_view({"title": "Mine only", "view_type": "list", "query": {"status": ["To Do"]}})["name"]
		as_user(DEV2)
		self.assertNotIn(view, [v["name"] for v in account_api.saved_views()])
		with self.assertRaises(frappe.PermissionError):
			account_api.save_view({"title": "Taken over"}, name=view)
		with self.assertRaises(frappe.PermissionError):
			account_api.delete_view(view)
		self.assertEqual(frappe.db.get_value("FlowTask Saved View", view, "title"), "Mine only")

	def test_requester_withdraws_only_their_own_request_before_triage(self):
		mine = self.request("Withdraw me")["name"]
		as_user(REQ2)
		with self.assertRaises((frappe.PermissionError, frappe.DoesNotExistError)):
			tasks_api.task_action(mine, "withdraw")
		as_user(REQ1)
		self.assertEqual(tasks_api.task_action(mine, "withdraw")["status"], "Cancelled")
		accepted = self.request("Already accepted")["name"]
		as_user(DEV1)
		tasks_api.task_action(accepted, "accept")
		as_user(REQ1)
		with self.assertRaises(frappe.PermissionError):
			tasks_api.task_action(accepted, "withdraw")
		self.assertEqual(self.doc(accepted).status, "To Do")

	def test_reject_needs_a_reason_and_duplicate_needs_another_existing_task(self):
		rejected = self.request("Reject me")["name"]
		original = self.request("Printer broken")["name"]
		copy = self.request("Printer broken again")["name"]
		as_user(DEV1)
		with self.assertRaises(frappe.ValidationError):
			tasks_api.task_action(rejected, "reject")
		self.assertEqual(tasks_api.task_action(rejected, "reject", reason="Not our system")["status"], "Cancelled")
		for values in ({}, {"duplicate_of": copy}, {"duplicate_of": "FT-99999"}):
			with self.assertRaises(frappe.ValidationError):
				tasks_api.task_action(copy, "duplicate", values=values)
		self.assertEqual(tasks_api.task_action(copy, "duplicate", values={"duplicate_of": original})["status"], "Cancelled")
		self.assertEqual(self.doc(copy).duplicate_of, original)
		as_user(REQ1)
		with self.assertRaises(frappe.PermissionError):
			tasks_api.task_action(original, "duplicate", values={"duplicate_of": copy})

	def test_a_subtask_starts_as_planned_work_not_in_the_inbox(self):
		# found in the browser run: the subtask form sends no status, the field default put every
		# developer's subtask into the shared Inbox (and its counter) as if an employee had sent it
		parent = self.dev_task("Parent with steps", assigned_to=DEV1)["name"]
		as_user(DEV1)
		child = tasks_api.create_task({"title": "Check the server log", "parent_task": parent, "assigned_to": DEV1})
		unassigned = tasks_api.create_task({"title": "Ask the vendor", "parent_task": parent})
		self.assertEqual((child["status"], unassigned["status"]), ("To Do", "To Do"))
		as_user(DEV2)
		inbox = [t["name"] for t in tasks_api.list_tasks(view="inbox")["tasks"]]
		self.assertNotIn(child["name"], inbox)
		self.assertNotIn(unassigned["name"], inbox)

	def test_reports_count_only_tasks_the_reader_may_see(self):
		from flowtask.api import reports as reports_api

		team = make_team("FX Team Reports", [DEV3])
		as_user(DEV1)
		dev_before = reports_api.summary("week")["open"]
		as_user(MGR)
		mgr_before = reports_api.summary("week")["open"]
		tasks_api.create_task({"title": "Team-only work", "team": team})
		self.assertEqual(reports_api.summary("week")["open"], mgr_before + 1)
		as_user(DEV1)
		self.assertEqual(reports_api.summary("week")["open"], dev_before, "another team's task stays out")
		as_user(REQ1)
		with self.assertRaises(frappe.PermissionError):
			reports_api.summary("week")


class TestUnversionedWrites(FixBase):
	"""Audit limitation 10: an update that does not send `modified` used to be last-writer-wins.

	Fields that hold someone's work as a whole (title, description, checklist, followers) now need a
	known base: the `modified` the caller edited, or the version this user last read through FlowTask.
	Plain fields (status, priority, dates, assignee, project) stay simple "set" calls, as before.
	"""

	def forget(self, user: str, name: str):
		from flowtask import freshness

		frappe.cache.delete_value(freshness.seen_key(user, name))

	def edit_as(self, user: str, name: str, values: dict):
		"""Another person's ordinary edit from the app (which always sends `modified`)."""
		as_user(user)
		current = tasks_api.get_task(name)
		tasks_api.update_task(name, values, modified=str(current["modified"]))

	def test_stale_description_is_refused_and_the_newer_text_stays(self):
		name = self.dev_task("Shared text", description="first wording")["name"]
		as_user(DEV1)
		tasks_api.get_task(name)
		self.edit_as(MGR, name, {"description": "manager's newer wording"})
		as_user(DEV1)
		with self.assertRaises(frappe.TimestampMismatchError):
			tasks_api.update_task(name, {"description": "edited from the old copy"})
		self.assertEqual(self.doc(name).description, "manager's newer wording")
		# after reading the task again the same call goes through
		tasks_api.get_task(name)
		tasks_api.update_task(name, {"description": "edited after reading"})
		self.assertEqual(self.doc(name).description, "edited after reading")

	def test_a_change_to_another_field_meanwhile_is_not_a_conflict(self):
		name = self.dev_task("Two fields", description="old")["name"]
		as_user(DEV1)
		tasks_api.get_task(name)
		self.edit_as(MGR, name, {"priority": "High"})
		as_user(DEV1)
		tasks_api.update_task(name, {"description": "new"})
		doc = self.doc(name)
		self.assertEqual((doc.description, doc.priority), ("new", "High"))

	def test_plain_fields_stay_simple_set_calls_without_a_version(self):
		name = self.dev_task("Blind writes")["name"]
		as_user(DEV1)
		self.forget(DEV1, name)
		tasks_api.update_task(name, {"priority": "Urgent", "due_date": add_days(nowdate(), 3)})
		self.assertEqual(self.doc(name).priority, "Urgent")
		self.forget(DEV1, name)
		# filling an empty field loses nobody's work, so an old client without a version still can
		tasks_api.update_task(name, {"description": "first text, nothing was there"})
		self.assertEqual(self.doc(name).description, "first text, nothing was there")
		self.forget(DEV1, name)
		with self.assertRaises(frappe.TimestampMismatchError):
			tasks_api.update_task(name, {"description": "written without ever reading the task"})
		self.assertEqual(self.doc(name).description, "first text, nothing was there")
		# sending the version that was edited works without a read first
		self.forget(DEV1, name)
		tasks_api.update_task(name, {"description": "with its version"}, modified=str(self.doc(name).modified))
		self.assertEqual(self.doc(name).description, "with its version")

	def test_a_blind_write_may_fill_an_empty_list_but_not_replace_one(self):
		name = self.dev_task("Followers blind")["name"]
		as_user(DEV1)
		self.forget(DEV1, name)
		tasks_api.update_task(name, {"followers": [DEV2]})
		self.assertEqual([r.user for r in self.doc(name).followers], [DEV2])
		self.forget(DEV1, name)
		with self.assertRaises(frappe.TimestampMismatchError):
			tasks_api.update_task(name, {"followers": [DEV3]})
		self.assertEqual([r.user for r in self.doc(name).followers], [DEV2])

	def test_a_description_that_is_only_a_picture_is_not_empty(self):
		name = self.dev_task("Picture only", description='<p><img src="/private/files/shot.png"></p>')["name"]
		as_user(DEV1)
		self.forget(DEV1, name)
		with self.assertRaises(frappe.TimestampMismatchError):
			tasks_api.update_task(name, {"description": "blind text over the picture"})
		self.assertIn("<img", self.doc(name).description)

	def test_quick_successive_saves_without_a_version_are_not_conflicts(self):
		name = self.dev_task("Typing fast")["name"]
		as_user(DEV1)
		tasks_api.get_task(name)
		tasks_api.update_task(name, {"description": "one"})
		tasks_api.update_task(name, {"description": "two"})
		tasks_api.update_task(name, {"title": "Typing fast, renamed"})
		doc = self.doc(name)
		self.assertEqual((doc.title, doc.description), ("Typing fast, renamed", "two"))

	def test_a_stale_checklist_does_not_delete_the_newer_item(self):
		name = self.dev_task("Steps", checklist=[{"title": "Back up the database"}])["name"]
		as_user(DEV1)
		mine = tasks_api.get_task(name)["checklist"]
		as_user(MGR)
		current = tasks_api.get_task(name)
		tasks_api.update_task(
			name, {"checklist": current["checklist"] + [{"title": "Tell the warehouse"}]}, modified=str(current["modified"])
		)
		as_user(DEV1)
		with self.assertRaises(frappe.TimestampMismatchError):
			tasks_api.update_task(name, {"checklist": mine + [{"title": "Restart the service"}]})
		self.assertEqual([r.title for r in self.doc(name).checklist], ["Back up the database", "Tell the warehouse"])

	def test_generic_rest_writes_follow_the_same_rule(self):
		from unittest import mock

		import frappe.client

		name = self.dev_task("Through REST", description="first")["name"]
		self.edit_as(MGR, name, {"description": "manager's newer wording"})
		as_user(DEV1)
		self.forget(DEV1, name)
		with mock.patch("flowtask.freshness.request_path", return_value="/api/method/frappe.client.set_value"):
			with self.assertRaises(frappe.TimestampMismatchError):
				frappe.client.set_value("FlowTask Task", name, "description", "stale REST text")
			frappe.client.set_value("FlowTask Task", name, "priority", "High")
		with mock.patch("flowtask.freshness.request_path", return_value=f"/api/resource/FlowTask Task/{name}"):
			doc = self.doc(name)
			doc.description = "stale PUT text"
			with self.assertRaises(frappe.TimestampMismatchError):
				doc.save()
		doc = self.doc(name)
		self.assertEqual((doc.description, doc.priority), ("manager's newer wording", "High"))
		# a REST body that carries `modified` is left to Frappe's own check, as before
		with mock.patch("flowtask.freshness.request_path", return_value=f"/api/resource/FlowTask Task/{name}"):
			frappe.local.form_dict = frappe._dict(description="with its version", modified=str(doc.modified))
			try:
				doc.description = "with its version"
				doc.save()
			finally:
				frappe.local.form_dict = frappe._dict()
		self.assertEqual(self.doc(name).description, "with its version")
		# Desk's form always sends the whole document with `modified`; it is not affected
		self.forget(DEV1, name)
		with mock.patch("flowtask.freshness.request_path", return_value="/api/method/frappe.desk.form.save.savedocs"):
			doc = self.doc(name)
			doc.description = "from the Desk form"
			doc.save()


class TestDeskAssignAndComments(FixBase):
	"""Frappe Desk's Assign To and comment box must follow FlowTask's rules (RC 0.0.2).

	Desk's assign_to only checks read access and writes assigned_to straight to the database;
	its comments go to Frappe's Comment table, which FlowTask never shows or notifies about.
	"""

	def desk_assign(self, user, name, assignee):
		from frappe.desk.form import assign_to

		as_user(user)
		return assign_to.add({"doctype": "FlowTask Task", "name": name, "assign_to": [assignee]})

	def todos(self, name):
		return frappe.get_all("ToDo", filters={"reference_type": "FlowTask Task", "reference_name": name, "status": "Open"}, pluck="allocated_to")

	def test_requester_cannot_assign_through_desk(self):
		name = self.request("Desk assign by requester")["name"]
		before = self.doc(name).assigned_to
		with self.assertRaises(frappe.PermissionError):
			self.desk_assign(REQ1, name, DEV2)
		as_user("Administrator")
		self.assertEqual(self.doc(name).assigned_to, before)
		self.assertEqual(self.todos(name), [])

	def test_developer_assigns_through_desk_with_flowtask_rules(self):
		name = self.dev_task("Desk assign by developer")["name"]
		self.desk_assign(DEV1, name, DEV2)
		as_user("Administrator")
		doc = self.doc(name)
		self.assertEqual(doc.assigned_to, DEV2)
		activity = frappe.get_all("FlowTask Activity", filters={"task": name, "activity_type": "Assignment"}, pluck="to_value")
		self.assertIn(DEV2, activity, "the assignment is in the task's history")
		self.assertTrue(self.notifications(name, DEV2), "the new assignee is told through FlowTask")

	def test_desk_cannot_assign_a_requester(self):
		name = self.dev_task("Desk assign to requester")["name"]
		with self.assertRaises(frappe.ValidationError):
			self.desk_assign(DEV1, name, REQ2)
		as_user("Administrator")
		self.assertNotEqual(self.doc(name).assigned_to, REQ2)

	def test_desk_methods_that_clear_the_assignee_are_routed_to_flowtask(self):
		routes = frappe.get_hooks("override_whitelisted_methods")
		for method in ("remove", "close", "remove_multiple"):
			self.assertEqual(routes.get(f"frappe.desk.form.assign_to.{method}", [None])[-1], f"flowtask.desk.{method}")

	def test_desk_unassign_goes_through_flowtask(self):
		from flowtask import desk

		name = self.dev_task("Desk unassign")["name"]
		self.desk_assign(DEV1, name, DEV2)
		as_user(DEV1)
		desk.remove("FlowTask Task", name, DEV2)
		as_user("Administrator")
		self.assertFalse(self.doc(name).assigned_to)
		activity = frappe.get_all("FlowTask Activity", filters={"task": name, "activity_type": "Assignment"}, fields=["from_value", "to_value"], order_by="creation")
		self.assertEqual((activity[-1].from_value, activity[-1].to_value or None), (DEV2, None))

	def test_requester_cannot_unassign_through_desk(self):
		from flowtask import desk

		name = self.request("Desk unassign by requester")["name"]
		self.desk_assign(DEV1, name, DEV2)
		with self.assertRaises(frappe.PermissionError):
			as_user(REQ1)
			desk.remove("FlowTask Task", name, DEV2)
		as_user("Administrator")
		self.assertEqual(self.doc(name).assigned_to, DEV2)

	def test_naming_someone_else_does_not_clear_the_assignee(self):
		# Desk clears assigned_to whoever is named in the call
		from flowtask import desk

		name = self.dev_task("Desk unassign wrong person")["name"]
		self.desk_assign(DEV1, name, DEV2)
		as_user(DEV1)
		desk.remove("FlowTask Task", name, DEV3)
		as_user("Administrator")
		self.assertEqual(self.doc(name).assigned_to, DEV2)

	def test_other_doctypes_keep_desk_behaviour(self):
		from flowtask import desk

		as_user("Administrator")
		note = frappe.get_doc({"doctype": "ToDo", "description": "fx desk passthrough", "allocated_to": "Administrator"}).insert()
		from frappe.desk.form import assign_to

		assign_to.add({"doctype": "ToDo", "name": note.name, "assign_to": [DEV2]})
		desk.remove("ToDo", note.name, DEV2)
		self.assertFalse(frappe.get_all("ToDo", filters={"reference_type": "ToDo", "reference_name": note.name, "status": "Open"}))

	def test_desk_comment_is_refused_with_a_pointer_to_flowtask(self):
		from frappe.desk.form.utils import add_comment

		name = self.request("Desk comment")["name"]
		as_user(REQ1)
		with self.assertRaises(frappe.ValidationError) as caught:
			add_comment("FlowTask Task", name, "<p>Hello from Desk</p>", REQ1, "Requester")
		self.assertIn("FlowTask", str(caught.exception))
		as_user("Administrator")
		self.assertFalse(frappe.get_all("Comment", filters={"reference_doctype": "FlowTask Task", "reference_name": name, "comment_type": "Comment"}))


class TestSubtaskPatch(FixBase):
	"""flowtask.patches.v0_1.subtasks_follow_parent: rows made by 0.0.1 follow the 0.0.2 rules."""

	def make_old_rows(self):
		parent = self.dev_task("Patch personal parent", visibility="Private", user=DEV1)["name"]
		as_user(DEV1)
		follow = self.doc(parent)
		follow.append("followers", {"user": DEV3})
		follow.save()
		child = self.dev_task("Patch child", parent_task=parent, user=DEV1)["name"]
		grandchild = self.dev_task("Patch grandchild", parent_task=child, user=DEV1)["name"]
		planned = self.dev_task("Patch planned parent", user=DEV2)["name"]
		inbox_sub = self.dev_task("Patch inbox subtask", parent_task=planned, user=DEV2)["name"]
		as_user("Administrator")
		# what 0.0.1 left behind: standard subtasks under a personal task, a subtask in the Inbox
		for name in (child, grandchild):
			frappe.db.set_value("FlowTask Task", name, {"visibility": "Standard", "assigned_to": None}, update_modified=False)
			frappe.db.delete("FlowTask Follower", {"parent": name})
		frappe.db.set_value("FlowTask Task", inbox_sub, "status", "Inbox", update_modified=False)
		return parent, child, grandchild, inbox_sub

	def test_patch_brings_old_subtasks_in_line_and_runs_again_safely(self):
		from flowtask.patches.v0_1 import subtasks_follow_parent

		parent, child, grandchild, inbox_sub = self.make_old_rows()
		before = {n: frappe.db.get_value("FlowTask Task", n, "modified") for n in (child, grandchild, inbox_sub)}
		self.assertTrue(can_read_task(self.doc(child), DEV2), "the leak the patch closes")

		for _run in range(2):
			subtasks_follow_parent.execute()
			for name in (child, grandchild):
				doc = self.doc(name)
				self.assertEqual(doc.visibility, "Private", name)
				self.assertEqual(doc.assigned_to, DEV1, name)
				self.assertEqual(sorted({r.user for r in doc.followers}), [DEV3], name)
				self.assertFalse(can_read_task(doc, DEV2), name)
				self.assertTrue(can_read_task(doc, DEV3), name)
			self.assertEqual(self.doc(inbox_sub).status, "To Do")
		after = {n: frappe.db.get_value("FlowTask Task", n, "modified") for n in before}
		self.assertEqual(before, after, "modified is kept")


class TestE2eFixture(unittest.TestCase):
	"""The browser tests' teardown (tests/e2e_fixture.py) once failed with "NameError: name 'flowtask' is
	not defined". The real error was MariaDB's 1020 "Record has changed since last read": a background
	job the tests had queued (an assignment notification) committed a Notification Log for a test user
	after teardown's transaction had read, and teardown's delete of that row was refused. bench execute
	hid it: it retries the dotted name with eval() and reports only the NameError."""

	E2E = "e2e.flowtask.invalid"

	def setUp(self):
		as_user("Administrator")
		self.path = os.path.join(tempfile.mkdtemp(), "missing-state.json")
		patcher = mock.patch("time.sleep")
		self.sleep = patcher.start()
		self.addCleanup(patcher.stop)

	def test_teardown_waits_for_queued_jobs_then_retries_a_refused_delete(self):
		from flowtask.tests import e2e_fixture as fx

		calls = []
		refused = frappe.QueryDeadlockError("(1020, \"Record has changed since last read in table 'tabNotification Log'\")")
		attempts = iter([refused, {"users": 5}])

		def remove():
			calls.append("remove")
			outcome = next(attempts)
			if isinstance(outcome, Exception):
				raise outcome
			return outcome

		with (
			mock.patch.object(fx, "_wait_for_background_jobs", side_effect=lambda *a, **k: calls.append("wait") or []),
			mock.patch.object(fx, "_remove_data", side_effect=remove),
			mock.patch.object(frappe.db, "rollback", side_effect=lambda *a, **k: calls.append("rollback")),
			mock.patch.object(frappe.db, "commit", side_effect=lambda *a, **k: calls.append("commit")),
		):
			counts = fx.teardown(path=self.path)
		self.assertEqual(counts, {"users": 5})
		self.assertEqual(calls, ["wait", "remove", "rollback", "remove", "commit"])

	def test_teardown_gives_up_after_a_few_refusals(self):
		from flowtask.tests import e2e_fixture as fx

		refused = frappe.QueryDeadlockError("(1020, 'Record has changed since last read')")
		err = io.StringIO()
		with (
			mock.patch.object(fx, "_wait_for_background_jobs", return_value=[]),
			mock.patch.object(fx, "_remove_data", side_effect=refused) as remove,
			mock.patch.object(frappe.db, "rollback"),
			mock.patch.object(frappe.db, "commit"),
			contextlib.redirect_stderr(err),
			self.assertRaises(SystemExit) as stop,
		):
			fx.teardown(path=self.path)
		self.assertEqual(stop.exception.code, 1)
		self.assertGreater(remove.call_count, 1)
		self.assertLessEqual(remove.call_count, 6)
		self.assertIn("Record has changed since last read", err.getvalue())

	def test_a_failure_prints_its_own_traceback_instead_of_bench_executes_name_error(self):
		from flowtask.tests import e2e_fixture as fx

		err = io.StringIO()
		for step, kwargs in ((fx.teardown, {}), (fx.setup, {})):
			with (
				mock.patch.object(fx, "_wait_for_background_jobs", return_value=[]),
				mock.patch.object(fx, "_e2e_users", side_effect=ValueError("the real reason")),
				mock.patch.object(frappe.db, "commit"),
				contextlib.redirect_stderr(err),
				self.assertRaises(SystemExit) as stop,
			):
				step(path=self.path, **kwargs)
			self.assertEqual(stop.exception.code, 1, step.__name__)
		self.assertEqual(err.getvalue().count("ValueError: the real reason"), 2)

	def test_waiting_for_jobs_stops_when_the_site_queue_is_empty_or_the_time_is_up(self):
		from flowtask.tests import e2e_fixture as fx

		site = frappe.local.site
		queue = iter([{site: ["make_notification_logs"]}, {site: ["make_notification_logs"]}, {}])
		with mock.patch("frappe.utils.background_jobs.get_jobs", side_effect=lambda **k: next(queue)) as jobs:
			self.assertEqual(fx._wait_for_background_jobs(timeout=30), [])
		self.assertEqual(jobs.call_count, 3)
		self.assertEqual(jobs.call_args.kwargs, {"site": site})

		with (
			mock.patch("frappe.utils.background_jobs.get_jobs", return_value={site: ["a_long_job"]}),
			mock.patch("time.monotonic", side_effect=itertools.chain([0, 1], itertools.repeat(31))),
		):
			self.assertEqual(fx._wait_for_background_jobs(timeout=30), ["a_long_job"])

	def test_cleanup_also_removes_the_contacts_mail_and_error_logs_of_the_test_users(self):
		from flowtask.tests import e2e_fixture as fx

		user = f"cleanup.check@{self.E2E}"
		make_user(user, "FlowTask Developer")
		for contact in frappe.get_all("Contact Email", {"email_id": user}, pluck="parent"):
			frappe.delete_doc("Contact", contact, force=1, ignore_permissions=True)

		def contact(name, *emails):
			doc = frappe.get_doc({"doctype": "Contact", "first_name": name, "email_ids": [{"email_id": e, "is_primary": i == 0} for i, e in enumerate(emails)]})
			return doc.insert(ignore_permissions=True).name

		def mail(owner):
			as_user(owner)
			doc = frappe.get_doc({"doctype": "Email Queue", "sender": "notifications@example.com", "message": "x", "status": "Not Sent", "recipients": [{"recipient": f"dev.b@{self.E2E}"}]})
			name = doc.insert(ignore_permissions=True).name
			as_user("Administrator")
			return name

		def error(owner):
			as_user(owner)
			name = frappe.log_error(title="e2e cleanup check").name
			as_user("Administrator")
			return name

		test_contact = contact("Cleanup Check", user)
		mixed = contact("Mixed Contact", f"keep@{DOMAIN}", f"other@{self.E2E}")
		test_mail, other_mail = mail(user), mail("Administrator")
		test_error, other_error = error(user), error("Administrator")

		fx._remove_data()
		self.assertFalse(frappe.db.exists("User", user))
		self.assertFalse(frappe.db.exists("Contact", test_contact))
		self.assertFalse(frappe.db.exists("Email Queue", test_mail))
		self.assertFalse(frappe.db.exists("Email Queue Recipient", {"parent": test_mail}))
		self.assertFalse(frappe.db.exists("Error Log", test_error))
		self.assertTrue(frappe.db.exists("Contact", mixed), "a contact with a real address is kept")
		self.assertTrue(frappe.db.exists("Email Queue", other_mail), "mail someone else queued is kept")
		self.assertTrue(frappe.db.exists("Error Log", other_error), "errors of other users are kept")


class TestFreshInstall(unittest.TestCase):
	"""A fresh `install-app` syncs DocTypes in directory order (os.listdir), which differs per server.

	`on_doctype_update` runs right after its own DocType's table is created, so it may only index that
	table: on erp.artglass.uz the Task hook ran before `tabFlowTask Follower` existed and the install
	failed with "Table ... doesn't exist"."""

	def _indexed_by(self, func):
		touched = []
		with mock.patch.object(frappe.db, "add_index", side_effect=lambda dt, *a, **k: touched.append(dt)):
			func()
		return touched

	def test_each_doctype_hook_indexes_only_its_own_table(self):
		for dt in frappe.get_all("DocType", filters={"module": "FlowTask"}, pluck="name"):
			module = frappe.get_module(f"flowtask.flowtask.doctype.{frappe.scrub(dt)}.{frappe.scrub(dt)}")
			hook = getattr(module, "on_doctype_update", None)
			if hook:
				self.assertEqual(set(self._indexed_by(hook)), {dt}, dt)

	def test_child_tables_index_their_own_lookup_columns(self):
		for dt in ("FlowTask Follower", "FlowTask Project Member"):
			module = frappe.get_module(f"flowtask.flowtask.doctype.{frappe.scrub(dt)}.{frappe.scrub(dt)}")
			self.assertIn(dt, self._indexed_by(module.on_doctype_update))

	def test_index_patch_still_covers_every_indexed_table(self):
		from flowtask.patches.v0_1 import add_indexes

		self.assertEqual(
			set(self._indexed_by(add_indexes.execute)),
			{"FlowTask Task", "FlowTask Time Entry", "FlowTask Follower", "FlowTask Project Member"},
		)


class TestSnapshotConflict(unittest.TestCase):
	"""MariaDB 11.6.2+ (innodb_snapshot_isolation, on by default; erp.artglass.uz runs 11.8) refuses to UPDATE
	a row another connection committed after this transaction's first read: error 1020, which Frappe raises
	as QueryDeadlockError. Opening a task marks its notifications read; if a new notification for the same
	user lands in that moment, mark_read answered 500 (seen 9 times in the browser tests)."""

	def setUp(self):
		frappe.set_user("Administrator")
		if not frappe.db.sql("select @@innodb_snapshot_isolation")[0][0]:
			self.skipTest("this MariaDB does not use snapshot isolation")
		# earlier tests leave row and gap locks on Notification Log in this run's open transaction; the
		# other connection's insert would wait for them, so start from a clean transaction
		frappe.db.rollback()
		from frappe.database import get_db

		conf = frappe.conf
		self.other = get_db(socket=conf.db_socket, host=conf.db_host, port=conf.db_port, user=conf.db_user,
			password=conf.db_password, cur_db_name=conf.db_name)
		self.other.connect()
		self.rows = []

	def tearDown(self):
		# this transaction holds the row locks of the UPDATE; release them (mark_read already rolled
		# back once) so the other connection can remove the rows it committed
		frappe.db.rollback()
		if self.rows:
			self.other.sql("delete from `tabNotification Log` where name in %s", (tuple(self.rows),))
			self.other.commit()
		self.other.close()

	def _arrive(self, task: str) -> str:
		"""A notification for Administrator, written and committed by another connection."""
		name = frappe.generate_hash(length=12)
		now = frappe.utils.now()
		self.other.sql(
			"""insert into `tabNotification Log` (name, creation, modified, owner, modified_by, for_user,
			document_type, document_name, subject, type, `read`) values (%s, %s, %s, 'Administrator',
			'Administrator', 'Administrator', 'FlowTask Task', %s, 'snapshot test', 'Alert', 0)""",
			(name, now, now, task),
		)
		self.other.commit()
		self.rows.append(name)
		return name

	def test_mark_read_survives_a_notification_committed_mid_request(self):
		task = "FT-SNAPSHOT-" + frappe.generate_hash(length=6)
		frappe.db.sql("select count(*) from `tabNotification Log`")  # this transaction's read view starts here
		arrived = self._arrive(task)
		result = account_api.mark_read(task=task)
		self.assertEqual(frappe.db.get_value("Notification Log", arrived, "read"), 1)
		self.assertIsInstance(result["unread"], int)



class TestAssignedOwnership(FixBase):
	"""A task given to someone is theirs (decided 2026-12-21): only the assignee accepts it and moves it
	through its statuses to Done. Whoever gave it and managers may plan, reassign and cancel it; other
	developers read and comment. Unassigned requests stay open to any developer."""

	def given(self, giver=DEV1, assignee=DEV2, **values) -> str:
		values.setdefault("status", "To Do")  # what "New task" sends unless another status is picked
		return self.dev_task("Fix the price report", user=giver, assigned_to=assignee, **values)["name"]

	def unassigned_request(self) -> str:
		name = self.request("Unassigned request")["name"]  # requests arrive in the Inbox with no assignee
		self.assertEqual((self.doc(name).status, self.doc(name).assigned_to), ("Inbox", None))
		return name

	def refused(self, user, fn, *args, **kwargs):
		as_user(user)
		with self.assertRaises(frappe.PermissionError, msg=f"{user} must be refused"):
			fn(*args, **kwargs)

	def test_only_the_assignee_moves_an_assigned_task_through_its_statuses(self):
		name = self.given()
		for user in (DEV3, DEV1, MGR):  # another developer, the giver, a manager
			self.refused(user, tasks_api.task_action, name, "complete")
			self.refused(user, tasks_api.update_task, name, {"status": "In Progress"})
			self.refused(user, tasks_api.move_task, name, "In Review", None, None)
			self.refused(user, tasks_api.task_action, name, "request_info", reason="Which report?")
		self.assertEqual(self.doc(name).status, "To Do")
		as_user(DEV2)
		tasks_api.update_task(name, {"status": "In Progress"})
		tasks_api.task_action(name, "complete")
		self.assertEqual(self.doc(name).status, "Done")
		for user in (DEV3, DEV1, MGR):
			self.refused(user, tasks_api.task_action, name, "reopen")
		as_user(DEV2)
		tasks_api.task_action(name, "reopen")
		self.assertEqual(self.doc(name).status, "To Do")

	def test_other_developers_cannot_take_or_change_an_assigned_task(self):
		name = self.given()
		self.refused(DEV3, tasks_api.update_task, name, {"assigned_to": DEV3})
		self.refused(DEV3, tasks_api.update_task, name, {"due_date": add_days(nowdate(), 3)})
		self.refused(DEV3, tasks_api.update_task, name, {"title": "Mine now"})
		self.refused(DEV3, tasks_api.task_action, name, "reject", reason="not needed")
		doc = self.doc(name)
		self.assertEqual((doc.assigned_to, doc.title, doc.status), (DEV2, "Fix the price report", "To Do"))
		# reading and commenting stay open
		as_user(DEV3)
		self.assertEqual(tasks_api.get_task(name)["name"], name)
		comments_api.add_comment(name, "I can help with the SQL")

	def test_a_request_given_in_the_inbox_is_accepted_only_by_its_assignee(self):
		name = self.unassigned_request()
		self.assertFalse(self.doc(name).assigned_by)  # nobody gave it yet
		as_user(MGR)
		tasks_api.update_task(name, {"assigned_to": DEV1})
		doc = self.doc(name)
		self.assertEqual((doc.status, doc.assigned_to, doc.assigned_by), ("Inbox", DEV1, MGR))
		self.refused(DEV2, tasks_api.task_action, name, "accept", values={"assigned_to": DEV2})
		self.refused(DEV2, tasks_api.task_action, name, "accept")
		self.refused(MGR, tasks_api.task_action, name, "accept")
		as_user(DEV1)
		tasks_api.task_action(name, "accept")
		self.assertEqual((self.doc(name).status, self.doc(name).assigned_to), ("To Do", DEV1))

	def test_giver_and_manager_plan_reassign_and_cancel(self):
		name = self.given()
		as_user(DEV1)
		tasks_api.update_task(name, {"due_date": add_days(nowdate(), 2), "priority": "High", "title": "Fix the price report today"})
		tasks_api.update_task(name, {"assigned_to": DEV3})
		self.assertEqual((self.doc(name).assigned_to, self.doc(name).assigned_by), (DEV3, DEV1))
		as_user(MGR)
		tasks_api.update_task(name, {"assigned_to": DEV2})
		self.assertEqual((self.doc(name).assigned_to, self.doc(name).assigned_by), (DEV2, MGR))
		as_user(DEV1)  # the giver is still the creator
		tasks_api.task_action(name, "reject", reason="Moved to next month")
		self.assertEqual(self.doc(name).status, "Cancelled")
		tasks_api.update_task(name, {"status": "To Do"})  # and may take the cancellation back
		self.assertEqual(self.doc(name).status, "To Do")
		# the previous assignee lost the task with the reassignment
		self.refused(DEV3, tasks_api.update_task, name, {"status": "In Progress"})

	def test_unassigned_requests_stay_open_to_any_developer(self):
		name = self.unassigned_request()
		as_user(DEV3)
		tasks_api.task_action(name, "accept", values={"assigned_to": DEV2})
		doc = self.doc(name)
		self.assertEqual((doc.status, doc.assigned_to, doc.assigned_by), ("To Do", DEV2, DEV3))
		# DEV3 gave it: plans it, but the work is DEV2's
		tasks_api.update_task(name, {"priority": "Urgent"})
		self.refused(DEV3, tasks_api.task_action, name, "complete")
		as_user(DEV2)
		tasks_api.task_action(name, "complete")
		self.assertEqual(self.doc(name).status, "Done")

	def test_taking_over_through_desk_assign_to_is_refused(self):
		from frappe.desk.form import assign_to

		name = self.given()
		as_user(DEV3)
		with self.assertRaises(frappe.PermissionError):
			assign_to.add({"doctype": "FlowTask Task", "name": name, "assign_to": [DEV3]})
		self.assertEqual(self.doc(name).assigned_to, DEV2)

	def test_assigned_by_cannot_be_forged(self):
		name = self.given()
		as_user(DEV2)
		with contextlib.suppress(frappe.ValidationError):
			tasks_api.update_task(name, {"assigned_by": DEV3, "priority": "Low"})
		self.assertEqual(self.doc(name).assigned_by, DEV1)

	def test_other_developers_do_not_track_time_on_it(self):
		name = self.given()
		self.refused(DEV3, time_api.start_timer, name)
		self.refused(DEV3, time_api.add_entry, name, 30)
		as_user(DEV3)
		self.assertFalse(tasks_api.get_task(name)["can"]["track_time"])
		for user in (DEV2, DEV1):  # the assignee and the giver keep their timer
			as_user(user)
			self.assertTrue(tasks_api.get_task(name)["can"]["track_time"])
			time_api.add_entry(name, 30)
		self.assertEqual(frappe.db.get_value("FlowTask Task", name, "actual_minutes"), 60)

	def test_panel_and_lists_offer_only_what_each_person_may_do(self):
		name = self.given()
		expect = {
			DEV3: (False, False, set()),
			DEV1: (True, False, {"duplicate", "reject"}),
			MGR: (True, False, {"duplicate", "reject", "archive"}),
			DEV2: (True, True, {"request_info", "complete", "duplicate", "reject"}),
		}
		for user, (write, work, actions) in expect.items():
			as_user(user)
			can = tasks_api.get_task(name)["can"]
			self.assertEqual((can["plan"], can["work"], set(can["actions"])), (write, work, actions), user)
			row = next(t for t in tasks_api.list_tasks(view="all")["tasks"] if t["name"] == name)
			self.assertEqual((row["can_write"], row["can_work"]), (write, work), user)


class TestAssignedByBackfill(FixBase):
	"""flowtask.patches.v0_1.backfill_assigned_by: tasks assigned before assigned_by existed learn who gave them."""

	def blank(self, name):
		frappe.db.set_value("FlowTask Task", name, "assigned_by", None, update_modified=False)

	def run_patch(self):
		from flowtask.patches.v0_1 import backfill_assigned_by

		as_user("Administrator")
		backfill_assigned_by.execute()

	def by(self, name):
		return frappe.db.get_value("FlowTask Task", name, "assigned_by")

	def test_giver_comes_from_the_assignment_history_or_the_author(self):
		created = self.dev_task("Created assigned", user=DEV1, assigned_to=DEV2, status="To Do")["name"]
		given = self.request("Given in the Inbox")["name"]
		as_user(MGR)
		tasks_api.update_task(given, {"assigned_to": DEV1})
		accepted = self.request("Accepted for someone")["name"]
		as_user(DEV3)
		tasks_api.task_action(accepted, "accept", values={"assigned_to": DEV2})
		reassigned = self.dev_task("Reassigned", user=DEV1, assigned_to=DEV2, status="To Do")["name"]
		as_user(MGR)
		tasks_api.update_task(reassigned, {"assigned_to": DEV3})
		unassigned = self.request("Nobody yet")["name"]
		for name in (created, given, accepted, reassigned, unassigned):
			self.blank(name)
		self.run_patch()
		self.assertEqual(
			[self.by(n) for n in (created, given, accepted, reassigned, unassigned)],
			[DEV1, MGR, DEV3, MGR, None],
		)

	def test_an_employee_never_becomes_the_giver_and_set_values_stay(self):
		# assigned through Desk by an employee-level account before the rule: no developer gave it
		name = self.request("Employee row")["name"]
		frappe.db.set_value("FlowTask Task", name, {"assigned_to": DEV2, "status": "To Do"}, update_modified=False)
		kept = self.dev_task("Already known", user=DEV1, assigned_to=DEV2, status="To Do")["name"]
		frappe.db.set_value("FlowTask Task", kept, "assigned_by", MGR, update_modified=False)
		modified = frappe.db.get_value("FlowTask Task", kept, "modified")
		self.run_patch()
		self.run_patch()  # safe to run again
		self.assertIsNone(self.by(name))
		self.assertEqual(self.by(kept), MGR)
		self.assertEqual(frappe.db.get_value("FlowTask Task", kept, "modified"), modified)
