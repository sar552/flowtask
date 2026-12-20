"""A transaction that leaves nothing behind on a real site.

Used by the test runner and the benchmark; use it for any one-off check too, instead of a bare
`frappe.connect()` script:

    from flowtask.tests.sandbox import sandbox

    with sandbox("mysite.local", test_mode=True):
        ...  # create users, tasks, run jobs: all of it is undone

- Every change is rolled back at the end, and any attempt to commit fails loudly. FlowTask's
  scheduler jobs commit after each task when they are not in test mode, so a script that calls
  them outside this sandbox writes its test data into the site for good.
- Frappe keeps Error Log in MyISAM on purpose (errors must survive a rollback), so every Error Log
  this process writes inside the sandbox is recorded and deleted afterwards. Rows written by other
  processes in the meantime (the web server, workers) are left alone.
"""

import contextlib

import frappe
import frappe.utils.error
from frappe.tests.utils import toggle_test_mode

# e-mail domains of the users the tests and the benchmark create
TEST_DOMAINS = ("test.flowtask.invalid", "fix.flowtask.invalid", "bench.flowtask.invalid")


@contextlib.contextmanager
def sandbox(site: str, *, test_mode: bool = False):
	frappe.init(site=site, sites_path=".")
	frappe.connect()
	leftovers = test_users()
	if leftovers:
		print(f"warning: the site already holds test users from an earlier run: {', '.join(leftovers)}")
	if test_mode:
		toggle_test_mode(True)
	frappe.db.begin()
	real_commit, real_log_error = frappe.db.commit, frappe.utils.error.log_error
	logged: list[str] = []

	def refuse_commit(*args, **kwargs):
		raise AssertionError("A commit here would write test data into the site for good")

	def recording_log_error(*args, **kwargs):
		doc = real_log_error(*args, **kwargs)
		if doc is not None and doc.name:
			logged.append(doc.name)
		return doc

	frappe.db.commit = refuse_commit
	frappe.log_error = frappe.utils.error.log_error = recording_log_error
	try:
		yield
	finally:
		frappe.db.rollback()
		frappe.db.commit = real_commit
		frappe.log_error = frappe.utils.error.log_error = real_log_error
		if test_mode:
			toggle_test_mode(False)
		for name in logged:
			frappe.db.delete("Error Log", {"name": name})  # MyISAM: takes effect without a commit
		if logged:
			print(f"error log: removed the {len(logged)} row(s) this run wrote")
		frappe.destroy()


def test_users() -> list[str]:
	return frappe.get_all(
		"User", or_filters=[["name", "like", f"%@{d}"] for d in TEST_DOMAINS], pluck="name"
	)
