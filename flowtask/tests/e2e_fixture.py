"""Users and settings for the browser tests in frontend/e2e (Playwright).

    bench --site <site> execute flowtask.tests.e2e_fixture.setup --kwargs "{'path': '<file>'}"
    bench --site <site> execute flowtask.tests.e2e_fixture.teardown --kwargs "{'path': '<file>'}"

The Playwright global setup and teardown call these; nobody needs to run them by hand.

* `setup` refuses any site that is not a development site with e-mail muted. It creates five users on
  the reserved domain e2e.flowtask.invalid with fresh random passwords, written only to `path` (git
  ignores it). While the tests run, new requests go to the test developer, so no real person hears
  about them.
* `teardown` removes everything those users created and puts the settings back. A run that crashed
  is cleaned up by the next `setup`.

Two things keep teardown from failing at random:

* It first waits for the site's background jobs. The tests queue some (notifications, the contacts
  Frappe makes for new users); a job that commits a row for a test user after teardown's transaction
  has read makes MariaDB refuse teardown's delete of that row (error 1020, "Record has changed since
  last read", which Frappe raises as QueryDeadlockError). Such a refusal is retried on a fresh
  transaction.
* An error is printed with its own traceback and the command exits with status 1. Without this,
  `bench execute` hides it: it retries the dotted name with eval() and reports only
  "NameError: name 'flowtask' is not defined".
"""

import functools
import json
import os
import secrets
import time
import traceback

import frappe

DOMAIN = "e2e.flowtask.invalid"
USERS = {
	"emp_a": ("Employee A", "FlowTask Requester"),
	"emp_b": ("Employee B", "FlowTask Requester"),
	"dev_a": ("Developer A", "FlowTask Developer"),
	"dev_b": ("Developer B", "FlowTask Developer"),
	"wrk": ("Worker W", "FlowTask Worker"),
	"mgr": ("Manager", "FlowTask Manager"),
}
SETTINGS = ("default_assignee", "default_team")


def _guard():
	if not (frappe.conf.get("developer_mode") or frappe.conf.get("allow_tests")):
		raise frappe.ValidationError(
			"FlowTask e2e: this site is not a development site. Run the browser tests only on a site with "
			"developer_mode or allow_tests in site_config.json."
		)
	if not frappe.conf.get("mute_emails"):
		raise frappe.ValidationError(
			"FlowTask e2e: e-mail is not muted on this site. Run `bench --site <site> set-config mute_emails 1` first."
		)


def _email(key: str) -> str:
	return f"{key.replace('_', '.')}@{DOMAIN}"


def _read(path: str) -> dict:
	try:
		with open(path, encoding="utf-8") as f:
			return json.load(f)
	except (OSError, ValueError):
		return {}


def _report_failure(step):
	@functools.wraps(step)
	def run(*args, **kwargs):
		try:
			return step(*args, **kwargs)
		except Exception:
			traceback.print_exc()
			raise SystemExit(1) from None  # nothing is committed: bench closes the connection

	return run


RETRY_ON = (frappe.QueryDeadlockError, frappe.QueryTimeoutError)


def _with_retry(step, attempts: int = 5):
	"""Runs `step` (which commits) again on a fresh transaction when MariaDB refuses it."""
	for attempt in range(1, attempts + 1):
		try:
			return step()
		except RETRY_ON as e:
			frappe.db.rollback()
			if attempt == attempts:
				raise
			print(f"FlowTask e2e: retrying after {e!r}")
			time.sleep(0.5 * attempt)


def _wait_for_background_jobs(timeout: float = 60) -> list[str]:
	"""Waits until no job of this site is queued or running; returns what is left when the time is up."""
	from frappe.utils.background_jobs import get_jobs

	site = frappe.local.site
	deadline = time.monotonic() + timeout
	while True:
		pending = get_jobs(site=site).get(site) or []
		if not pending:
			return []
		if time.monotonic() >= deadline:
			print(f"FlowTask e2e: going on while these jobs still run: {pending}")
			return pending
		time.sleep(0.5)


@_report_failure
def setup(path: str):
	_guard()
	frappe.set_user("Administrator")
	previous = _read(path)
	if _e2e_users():
		_wait_for_background_jobs()

		def clean():
			_remove_data()
			frappe.db.commit()

		_with_retry(clean)
	settings = frappe.get_single("FlowTask Settings")
	saved = {}
	for field in SETTINGS:
		value = settings.get(field)
		# a crashed run left its own value behind: keep the one saved before it
		if field == "default_assignee" and value and str(value).endswith("@" + DOMAIN):
			value = (previous.get("settings") or {}).get(field)
		saved[field] = value

	users = {}
	for key, (full_name, role) in USERS.items():
		email = _email(key)
		password = "E2e-" + secrets.token_urlsafe(18)
		first, _, last = full_name.partition(" ")
		user = frappe.get_doc(
			{
				"doctype": "User",
				"email": email,
				"first_name": first,
				"last_name": last,
				"language": "en",
				"send_welcome_email": 0,
				"enabled": 1,
				"new_password": password,
				"roles": [{"role": role}],
			}
		)
		user.flags.ignore_password_policy = True
		user.insert(ignore_permissions=True)
		users[key] = {"email": email, "password": password, "role": role, "full_name": full_name}

	settings.default_assignee = users["dev_a"]["email"]
	settings.default_team = None
	settings.flags.ignore_permissions = True
	settings.save()
	frappe.db.commit()

	os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
	with open(path, "w", encoding="utf-8") as f:
		json.dump({"users": users, "settings": saved}, f, indent=1)
	os.chmod(path, 0o600)
	return {"users": sorted(u["email"] for u in users.values())}


@_report_failure
def teardown(path: str):
	_guard()
	frappe.set_user("Administrator")
	state = _read(path)
	_wait_for_background_jobs()

	def clean():
		counts = _remove_data()
		saved = state.get("settings")
		if saved is not None:
			settings = frappe.get_single("FlowTask Settings")
			for field in SETTINGS:
				settings.set(field, saved.get(field))
			settings.flags.ignore_permissions = True
			settings.save()
		frappe.db.commit()
		return counts

	counts = _with_retry(clean)
	try:
		os.remove(path)
	except OSError:
		pass
	return counts


def _e2e_users() -> list[str]:
	return frappe.get_all("User", {"name": ["like", f"%@{DOMAIN}"]}, pluck="name")


def _remove_traces() -> dict:
	"""What Frappe made around the test users: their contacts (every address on them is a test address),
	the e-mail they queued (never sent: e-mail is muted) and the errors logged while they were signed in.
	Matched on the reserved domain, so leftovers of a crashed run go too."""
	like = f"%@{DOMAIN}"
	listed = set(frappe.get_all("Contact Email", {"parenttype": "Contact", "email_id": ["like", like]}, pluck="parent"))
	real = set(frappe.get_all("Contact Email", {"parent": ["in", list(listed) or ["-"]], "email_id": ["not like", like]}, pluck="parent"))
	contacts = sorted(listed - real)
	for name in contacts:
		frappe.delete_doc("Contact", name, force=1, ignore_permissions=True)
	mail = frappe.get_all("Email Queue", {"owner": ["like", like]}, pluck="name")
	if mail:
		frappe.db.delete("Email Queue Recipient", {"parent": ["in", mail]})
		frappe.db.delete("Email Queue", {"name": ["in", mail]})
	errors = frappe.get_all("Error Log", {"owner": ["like", like]}, pluck="name")
	if errors:
		frappe.db.delete("Error Log", {"name": ["in", errors]})
	return {"contacts": len(contacts), "emails": len(mail), "errors": len(errors)}


def _remove_data() -> dict:
	"""Deletes the e2e users and every record they created; nothing anyone else made."""
	users = _e2e_users()
	traces = _remove_traces()
	if not users:
		return traces
	assert all(u.endswith("@" + DOMAIN) for u in users)
	tasks = frappe.get_all("FlowTask Task", {"owner": ["in", users]}, pluck="name")
	projects = frappe.get_all("FlowTask Project", {"owner": ["in", users]}, pluck="name")
	teams = frappe.get_all("FlowTask Team", {"owner": ["in", users]}, pluck="name")
	comments = frappe.get_all("FlowTask Comment", {"task": ["in", tasks or ["-"]]}, pluck="name")
	notes = frappe.get_all("FlowTask Internal Note", {"task": ["in", tasks or ["-"]]}, pluck="name")
	T, P, C = tasks or ["-"], projects or ["-"], (comments + notes) or ["-"]

	files = set(frappe.get_all("File", {"owner": ["in", users]}, pluck="name"))
	files |= set(frappe.get_all("File", {"attached_to_doctype": "FlowTask Task", "attached_to_name": ["in", T]}, pluck="name"))
	files |= set(
		frappe.get_all(
			"File",
			{"attached_to_doctype": ["in", ["FlowTask Comment", "FlowTask Internal Note"]], "attached_to_name": ["in", C]},
			pluck="name",
		)
	)
	for name in files:
		frappe.delete_doc("File", name, force=1, ignore_permissions=True, delete_permanently=True)

	plan = [
		("FlowTask Comment", {"task": ["in", T]}),
		("FlowTask Internal Note", {"task": ["in", T]}),
		("FlowTask Activity", {"task": ["in", T]}),
		("FlowTask Time Entry", {"task": ["in", T]}),
		("FlowTask Time Entry", {"user": ["in", users]}),
		("FlowTask Checklist Item", {"parent": ["in", T]}),
		("FlowTask Follower", {"parent": ["in", T]}),
		("FlowTask Follower", {"user": ["in", users]}),
		("FlowTask Project Member", {"parent": ["in", P]}),
		("FlowTask Project Member", {"user": ["in", users]}),
		("FlowTask Team Member", {"parent": ["in", teams or ["-"]]}),
		("FlowTask Team Member", {"user": ["in", users]}),
		("FlowTask Saved View", {"owner": ["in", users]}),
		("Tag Link", {"document_type": "FlowTask Task", "document_name": ["in", T]}),
		("ToDo", {"reference_type": "FlowTask Task", "reference_name": ["in", T]}),
		("ToDo", {"allocated_to": ["in", users]}),
		("Version", {"ref_doctype": ["like", "FlowTask%"], "docname": ["in", tasks + projects + teams + comments + notes or ["-"]]}),
		("Comment", {"reference_doctype": ["like", "FlowTask%"], "reference_name": ["in", tasks + projects or ["-"]]}),
		("Activity Log", {"user": ["in", users]}),
		("Activity Log", {"reference_doctype": ["like", "FlowTask%"], "reference_name": ["in", T]}),
		("Notification Log", {"for_user": ["in", users]}),
		("Notification Log", {"from_user": ["in", users]}),
		("Notification Log", {"document_type": "FlowTask Task", "document_name": ["in", T]}),
		("FlowTask Task", {"name": ["in", T]}),
		("FlowTask Project", {"name": ["in", P]}),
		("FlowTask Team", {"name": ["in", teams or ["-"]]}),
		("Sessions", {"user": ["in", users]}),
	]
	counts = {"tasks": len(tasks), "projects": len(projects), "teams": len(teams), "files": len(files)}
	for doctype, filters in plan:
		frappe.db.delete(doctype, filters)
	if frappe.db.has_column("FlowTask User Preferences", "user"):
		frappe.db.delete("FlowTask User Preferences", {"user": ["in", users]})
	for user in users:
		frappe.delete_doc("User", user, force=1, ignore_permissions=True)
	counts["users"] = len(users)
	return counts | traces
