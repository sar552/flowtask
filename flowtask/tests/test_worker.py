"""The FlowTask Worker role (decided 2026-12-21).

A worker does the tasks given to them the way a developer does (accept, statuses, complete, timer,
checklist, subtasks) and gives tasks to anyone who works, but sees only their own tasks: given to
them, given or written by them, followed, personal. No Inbox, no other people's tasks, no reports,
no settings. A worker's task without an assignee is a request: it lands in the Inbox for the
developers. Internal notes show on the tasks a worker does or gave, never where they only asked.
"""

import frappe
from frappe.utils import add_days, nowdate

from flowtask import install
from flowtask.api import comments as comments_api
from flowtask.api import reports as reports_api
from flowtask.api import tasks as tasks_api
from flowtask.api import time as time_api
from flowtask.api import workspace as workspace_api
from flowtask.permissions import access_level, can_read_task
from flowtask.tests.test_fixes import DEV1, DEV2, DOMAIN, MGR, REQ1, FixBase
from flowtask.tests.test_workflow import as_user, make_user

WORKER = "FlowTask Worker"
WRK1 = f"fx-worker-1@{DOMAIN}"
WRK2 = f"fx-worker-2@{DOMAIN}"


class WorkerBase(FixBase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		install.ensure_roles()  # the role comes from the installer, as on a live site after migrate
		for email in (WRK1, WRK2):
			make_user(email, WORKER)

	def refused(self, user, fn, *args, **kwargs):
		as_user(user)
		# a task the user may not read answers like a missing one
		with self.assertRaises((frappe.PermissionError, frappe.DoesNotExistError), msg=f"{user} must be refused"):
			fn(*args, **kwargs)

	def given(self, giver=DEV1, assignee=WRK1, title="Install 5 glass panels", **values) -> str:
		values.setdefault("status", "To Do")
		as_user(giver)
		return tasks_api.create_task({"title": title, "assigned_to": assignee, **values})["name"]

	def names(self, user, view="all", **kwargs) -> set:
		as_user(user)
		return {r["name"] for r in tasks_api.list_tasks(view=view, page_length=200, **kwargs)["tasks"]}


class TestWorkerRole(WorkerBase):
	def test_the_role_exists_and_ranks_between_requester_and_developer(self):
		self.assertTrue(frappe.db.exists("Role", WORKER))
		self.assertEqual(frappe.db.get_value("Role", WORKER, "desk_access"), 1)
		self.assertIn(WORKER, install.ROLES)
		self.assertEqual(access_level(WRK1), "worker")
		user = frappe.get_doc("User", WRK2)
		user.flags.ignore_permissions = True
		user.add_roles("FlowTask Requester")
		frappe.local.flowtask_perm_cache = {}
		self.assertEqual(access_level(WRK2), "worker")  # the higher role counts

	def test_a_worker_sees_only_their_own_tasks(self):
		mine = self.given(assignee=WRK1)  # given to them
		others = self.given(assignee=WRK2, title="Somebody else's job")
		dev_only = self.given(assignee=DEV2, title="Developer work")
		request = self.request("Employee request")["name"]  # an Inbox request of an employee
		as_user(WRK1)
		gave = tasks_api.create_task({"title": "Measure the window", "assigned_to": WRK2, "status": "To Do"})["name"]
		personal = tasks_api.create_task({"title": "Buy gloves", "visibility": "Private"})["name"]
		followed = self.given(assignee=DEV2, title="Watch this", followers=[WRK1])
		visible = self.names(WRK1)
		self.assertTrue({mine, gave, personal, followed} <= visible)
		self.assertFalse({others, dev_only, request} & visible)
		self.refused(WRK1, tasks_api.get_task, others)
		self.refused(WRK1, tasks_api.list_tasks, view="inbox")
		# the receiving worker sees what was given to them, and the giver keeps seeing it
		self.assertIn(gave, self.names(WRK2))
		self.assertFalse(can_read_task(self.doc(personal), WRK2))
		as_user(WRK1)
		self.assertNotIn(others, {r["name"] for r in tasks_api.search("job")})

	def test_a_worker_does_a_task_given_to_them_like_a_developer(self):
		name = self.given(assignee=WRK1, due_date=add_days(nowdate(), 2))
		as_user(WRK1)
		data = tasks_api.get_task(name)
		self.assertTrue(data["can"]["work"])
		self.assertTrue(data["can"]["track_time"])
		self.assertIn("complete", data["can"]["actions"])
		tasks_api.update_task(name, {"status": "In Progress", "checklist": [{"title": "Cut", "done": 1}]})
		time_api.start_timer(name)
		self.assertEqual(time_api.get_timer()["entry"]["task"], name)
		time_api.stop_timer()
		sub = tasks_api.create_task({"title": "Seal the edges", "parent_task": name})
		self.assertEqual((sub["assigned_to"], sub["status"]), (WRK1, "To Do"))  # their own step of work
		tasks_api.task_action(name, "complete")
		self.assertEqual(self.doc(name).status, "Done")
		tasks_api.task_action(name, "reopen")
		self.assertEqual(self.doc(name).status, "To Do")
		self.assertIn(name, self.names(WRK1, "my"))
		self.assertIn(name, self.names(WRK1, "board"))

	def test_an_inbox_task_given_to_a_worker_is_accepted_by_that_worker(self):
		name = self.request("Fix the door")["name"]
		as_user(DEV1)
		tasks_api.update_task(name, {"assigned_to": WRK1})
		self.assertEqual(self.doc(name).status, "Inbox")
		self.refused(WRK2, tasks_api.task_action, name, "accept")
		as_user(WRK1)
		self.assertIn("accept", tasks_api.get_task(name)["can"]["actions"])
		tasks_api.task_action(name, "accept")
		self.assertEqual((self.doc(name).status, self.doc(name).assigned_to), ("To Do", WRK1))

	def test_a_worker_gives_a_task_and_plans_it_but_only_the_assignee_moves_it(self):
		name = self.given(giver=WRK1, assignee=WRK2)
		doc = self.doc(name)
		self.assertEqual((doc.assigned_by, doc.requested_by, doc.status), (WRK1, WRK1, "To Do"))
		self.assertTrue(self.notifications(name, WRK2))
		self.refused(WRK1, tasks_api.task_action, name, "complete")
		self.refused(WRK1, tasks_api.update_task, name, {"status": "In Progress"})
		as_user(WRK1)
		tasks_api.update_task(name, {"due_date": add_days(nowdate(), 5), "priority": "High"})
		self.assertEqual(self.doc(name).priority, "High")
		as_user(WRK2)
		tasks_api.task_action(name, "complete")
		self.assertEqual(self.doc(name).status, "Done")
		# a worker may give work to a developer too
		to_dev = self.given(giver=WRK1, assignee=DEV2, title="Check the price")
		self.assertEqual(self.doc(to_dev).assigned_by, WRK1)
		self.assertIn(to_dev, self.names(DEV2, "my"))

	def test_a_worker_task_without_an_assignee_is_a_request_for_the_developers(self):
		as_user(WRK1)
		name = tasks_api.create_task({"title": "The cutting machine is broken", "status": "To Do"})["name"]
		doc = self.doc(name)
		self.assertEqual((doc.status, doc.assigned_to, doc.requested_by), ("Inbox", None, WRK1))
		self.assertTrue(self.notifications(name, DEV1))  # the default assignee hears about it
		self.assertIn(name, self.names(DEV2, "inbox"))
		self.assertIn(name, self.names(WRK1, "requests"))
		self.refused(WRK1, tasks_api.task_action, name, "accept")
		as_user(WRK1)
		tasks_api.task_action(name, "withdraw")
		self.assertEqual(self.doc(name).status, "Cancelled")

	def test_a_worker_cannot_put_someone_else_as_requester(self):
		as_user(WRK1)
		name = tasks_api.create_task({"title": "Order sealant", "assigned_to": WRK1, "requested_by": REQ1})["name"]
		self.assertEqual(self.doc(name).requested_by, WRK1)


class TestWorkerNotes(WorkerBase):
	def test_internal_notes_show_on_tasks_a_worker_does_or_gave(self):
		doing = self.given(assignee=WRK1)
		gave = self.given(giver=WRK1, assignee=DEV2, title="Ask the developers")
		as_user(DEV1)
		asked = tasks_api.create_task({"title": "Worker asked for this", "assigned_to": DEV2, "status": "To Do"})["name"]
		frappe.db.set_value("FlowTask Task", asked, "requested_by", WRK1)
		for name in (doing, gave, asked):
			as_user(DEV2 if name != doing else DEV1)
			comments_api.add_comment(name, f"Internal about {name}", internal=1)
		as_user(WRK1)
		for name in (doing, gave):
			self.assertTrue(tasks_api.get_task(name)["can"]["internal"])
			kinds = {i["kind"] for i in comments_api.timeline(name)["items"]}
			self.assertIn("note", kinds)
		comments_api.add_comment(doing, "Glass arrives tomorrow", internal=1)
		# only the requester: no notes, no writing them
		self.assertFalse(tasks_api.get_task(asked)["can"]["internal"])
		self.assertNotIn("note", {i["kind"] for i in comments_api.timeline(asked)["items"]})
		self.refused(WRK1, comments_api.add_comment, asked, "Let me in", internal=1)
		notes = frappe.get_list("FlowTask Internal Note", fields=["task"], limit=100)
		self.assertEqual({n.task for n in notes} & {doing, gave, asked}, {doing, gave})


class TestWorkerScope(WorkerBase):
	def test_developers_and_managers_can_pick_a_worker_as_assignee(self):
		as_user(MGR)
		people = {p["name"] for p in workspace_api.people(q="fx worker", purpose="assign")}
		self.assertIn(WRK1, people)
		as_user(WRK1)
		people = {p["name"] for p in workspace_api.people(q="fx", purpose="assign")}
		self.assertTrue({WRK2, DEV1, MGR} <= people)
		self.assertNotIn(REQ1, people)  # an employee who only asks is not given tasks

	def test_no_reports_teams_settings_or_new_projects_for_a_worker(self):
		self.refused(WRK1, reports_api.summary)
		self.refused(WRK1, workspace_api.list_teams)
		self.refused(WRK1, workspace_api.save_settings, {"workspace_name": "Mine"})
		self.refused(WRK1, workspace_api.save_project, {"project_name": "Worker project"})
		as_user(MGR)
		member = workspace_api.save_project({"project_name": "Glass line", "members": [WRK1]})["name"]
		other = workspace_api.save_project({"project_name": "Website"})["name"]
		as_user(WRK1)
		listed = {p["name"] for p in workspace_api.list_projects()}
		self.assertIn(member, listed)
		self.assertNotIn(other, listed)
		self.refused(WRK1, workspace_api.save_project, {"project_name": "Renamed"}, name=member)

	def test_counts_have_no_inbox_for_a_worker(self):
		as_user(WRK1)
		before = tasks_api.counts()
		self.given(assignee=WRK1, due_date=nowdate())
		as_user(WRK1)
		after = tasks_api.counts()
		self.assertNotIn("inbox", after)
		self.assertEqual((after["my"] - before["my"], after["today"] - before["today"]), (1, 1))
