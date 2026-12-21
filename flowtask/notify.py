"""Notifications and real-time events.

One call per event: `notify(task, event, recipients)`. Delivery goes through
channels; in-app (Frappe Notification Log) and email ship with the app, more
channels (Raven, Telegram, ...) plug in through the `flowtask_notification_channels`
hook: a list of dotted paths to `fn(user, task, event, subject, actor, lang)`.
"""

import html

import frappe
from frappe import _
from frappe.utils import escape_html, get_fullname, get_url, strip_html

from flowtask.permissions import DEVELOPER, MANAGER, can_read_task, can_see_internal, staff_users, team_people

# event -> the preference switch that controls it
EVENT_PREFERENCE = {
	"new_request": "notify_assignment",
	"assigned": "notify_assignment",
	"requested_for": "notify_assignment",
	"followed": "notify_assignment",
	"status": "notify_status",
	"completed": "notify_status",
	"reopened": "notify_status",
	"confirmed": "notify_status",
	"reopen_requested": "notify_status",
	"info_requested": "notify_status",
	"replied": "notify_comment",
	"comment": "notify_comment",
	"note": "notify_comment",
	"mention": None,  # always delivered
	"due_soon": "notify_due",
	"overdue": "notify_due",
}

SUPPORTED_LANGS = ("uz", "ru", "en")


def user_prefs(user: str) -> dict:
	if not hasattr(frappe.local, "flowtask_prefs_cache"):
		frappe.local.flowtask_prefs_cache = {}
	cache = frappe.local.flowtask_prefs_cache
	if user not in cache:
		row = frappe.db.get_value(
			"FlowTask User Preferences",
			{"user": user},
			[
				"language",
				"email_notifications",
				"notify_assignment",
				"notify_status",
				"notify_comment",
				"notify_due",
			],
			as_dict=True,
		)
		cache[user] = row or frappe._dict(
			email_notifications=0, notify_assignment=1, notify_status=1, notify_comment=1, notify_due=1
		)
	return cache[user]


def user_language(user: str) -> str:
	lang = user_prefs(user).get("language") or frappe.db.get_value("User", user, "language")
	if lang in SUPPORTED_LANGS:
		return lang
	return frappe.db.get_single_value("FlowTask Settings", "default_language") or "uz"


def _subject(task, event: str, actor: str, lang: str, extra: str | None) -> str:
	who = escape_html(get_fullname(actor))
	title = escape_html(task.title or "")
	texts = {
		"new_request": _("{0} sent a new request", lang=lang),
		"assigned": _("{0} assigned a task to you", lang=lang),
		"requested_for": _("{0} created a request on your behalf", lang=lang),
		"followed": _("{0} added you as a follower", lang=lang),
		"status": _("{0} changed the status to {1}", lang=lang),
		"completed": _("{0} completed the task", lang=lang),
		"reopened": _("{0} reopened the task", lang=lang),
		"confirmed": _("{0} confirmed the work is done", lang=lang),
		"reopen_requested": _("{0} asked to reopen the task", lang=lang),
		"info_requested": _("{0} needs more information from you", lang=lang),
		"replied": _("{0} replied", lang=lang),
		"comment": _("{0} commented", lang=lang),
		"note": _("{0} added an internal note", lang=lang),
		"mention": _("{0} mentioned you", lang=lang),
		"due_soon": _("Due soon", lang=lang),
		"overdue": _("Overdue", lang=lang),
	}
	status = escape_html(_(extra, lang=lang)) if extra else ""
	text = texts[event].format(f"<b>{who}</b>", f"<b>{status}</b>")
	return f"{text}: <b>{escape_html(task.name)}</b> {title}"


def _allowed(user: str, event: str) -> bool:
	key = EVENT_PREFERENCE.get(event)
	return True if key is None else bool(user_prefs(user).get(key, 1))


def notify(
	task,
	event: str,
	recipients,
	actor: str | None = None,
	extra: str | None = None,
	staff_only=False,
	system=False,
):
	"""Deliver one event to each enabled recipient who may read the task, except the actor.

	`system=True` (scheduled reminders) delivers to the actor too: nobody "did" the event.
	"""
	actor = actor or frappe.session.user
	seen = set()
	for user in recipients:
		if not user or user in seen or user in ("Guest",) or (user == actor and not system):
			continue
		seen.add(user)
		if not _enabled(user):
			continue
		if staff_only and not can_see_internal(task, user):
			continue
		if not can_read_task(task, user) or not _allowed(user, event):
			continue
		lang = user_language(user)
		subject = _subject(task, event, actor, lang, extra)
		for channel in (in_app_channel, email_channel):
			_deliver(channel, user, task, event, subject, actor, lang)
		extra_channels = _extra_channels()
		if extra_channels:
			# other apps' channels (Telegram, Raven, ...) run only once the change is saved,
			# so a rolled-back action pings nobody and a slow channel never slows the save
			args = dict(user=user, task_name=task.name, event=event, subject=subject, actor=actor, lang=lang)
			if frappe.in_test:
				_run_extra_channels(**args)
			else:
				frappe.db.after_commit.add(lambda args=args: _run_extra_channels(**args))


def _deliver(channel, user, task, event, subject, actor, lang):
	try:
		channel(user=user, task=task, event=event, subject=subject, actor=actor, lang=lang)
	except Exception:
		frappe.log_error(title=f"FlowTask notification channel failed: {getattr(channel, '__name__', channel)}")


def _enabled(user: str) -> bool:
	if not hasattr(frappe.local, "flowtask_enabled_cache"):
		frappe.local.flowtask_enabled_cache = {}
	cache = frappe.local.flowtask_enabled_cache
	if user not in cache:
		cache[user] = bool(frappe.db.get_value("User", user, "enabled"))
	return cache[user]


def _extra_channels():
	return [frappe.get_attr(path) for path in frappe.get_hooks("flowtask_notification_channels") or []]


def _run_extra_channels(user, task_name, event, subject, actor, lang):
	task = frappe.get_doc("FlowTask Task", task_name)
	for channel in _extra_channels():
		_deliver(channel, user, task, event, subject, actor, lang)


def in_app_channel(user, task, event, subject, actor, lang):
	from frappe.desk.doctype.notification_log.notification_log import enqueue_create_notification

	doc = {
		"type": "Alert",
		"document_type": "FlowTask Task",
		"document_name": task.name,
		"subject": subject,
		"from_user": actor,
		"link": f"/flowtask/task/{task.name}",
	}
	# Frappe looks recipients up by email, which is not always the user's name (e.g. Administrator)
	email = frappe.db.get_value("User", user, "email") or user
	if frappe.in_test:
		enqueue_create_notification([email], doc)
	else:
		# only once the change is saved: a rolled-back action must not page anyone
		frappe.db.after_commit.add(lambda: enqueue_create_notification([email], doc))


def email_channel(user, task, event, subject, actor, lang):
	if event in ("note",):
		return
	if not frappe.db.get_single_value("FlowTask Settings", "send_email_notifications"):
		return
	if not user_prefs(user).get("email_notifications"):
		return
	email = frappe.db.get_value("User", user, "email")
	if not email:
		return
	link = get_url(f"/flowtask/task/{task.name}")
	frappe.sendmail(
		recipients=[email],
		subject=html.unescape(strip_html(subject)),
		message=f"<p>{subject}</p><p><a href='{link}'>{escape_html(_('Open task', lang=lang))}</a></p>",
		reference_doctype="FlowTask Task",
		reference_name=task.name,
		delayed=True,
	)


def triage_recipients(task) -> list[str]:
	"""Who hears about a new request: the team's default assignee, else the settings' default assignee,
	else the team, else every developer and manager. A disabled or no-longer-staff default is skipped,
	so a request never lands with someone who has left."""
	settings = frappe.get_cached_doc("FlowTask Settings")
	staff = staff_users()

	def usable(user):
		return bool(user) and user in staff

	team = {}
	if task.team:
		team = (
			frappe.db.get_value("FlowTask Team", {"name": task.team, "disabled": 0}, ["default_assignee", "lead"], as_dict=True)
			or {}
		)
		if usable(team.get("default_assignee")):
			return [team["default_assignee"]]
	if usable(settings.default_assignee):
		return [settings.default_assignee]
	if team:
		members = frappe.get_all(
			"FlowTask Team Member", filters={"parent": task.team, "parenttype": "FlowTask Team"}, pluck="user"
		)
		people = [u for u in {*members, team.get("lead")} if usable(u)]
		if people:
			return people
	return [user for user, roles in _flowtask_role_holders().items() if roles]


def _flowtask_role_holders() -> dict[str, set]:
	rows = frappe.get_all(
		"Has Role",
		filters={"role": ["in", [DEVELOPER, MANAGER]], "parenttype": "User"},
		fields=["parent", "role"],
	)
	staff = staff_users()
	holders: dict[str, set] = {}
	for r in rows:
		if r.parent in staff:
			holders.setdefault(r.parent, set()).add(r.role)
	return holders


# ---------------------------------------------------------------- real-time


def audience(task, staff_only=False) -> list[str]:
	"""Users who may read the task right now (for real-time pushes).

	Staff are picked by the same rule as `can_read_task` for a Standard task (managers, and
	developers of the task's team, or all developers when it has none) with one team query,
	instead of checking every staff member one by one. The task's own circle is checked in full."""
	out = set()
	if task.get("visibility") != "Private":
		team = task.get("team")
		members = team_people(team) if team else set()
		for user, lvl in staff_users().items():
			if lvl == "manager" or not team or user in members:
				out.add(user)
	circle = {task.owner, task.get("assigned_to"), task.get("requested_by"), task.get("assigned_by")}
	circle.update(r.user for r in task.get("followers") or [])
	for user in circle - out - {None}:
		if (not staff_only or can_see_internal(task, user)) and can_read_task(task, user):
			out.add(user)
	return sorted(out)


def broadcast(task, kind: str = "task", staff_only=False, extra: dict | None = None, also: list | None = None):
	"""Tell every authorized open client that something about the task changed.

	The payload carries only ids; clients re-read the task through the permission-checked API.
	"""
	message = {"kind": kind, "task": task.name}
	if extra:
		message.update(extra)
	users = set(audience(task, staff_only=staff_only))
	users.update(also or [])
	for user in users:
		frappe.publish_realtime("flowtask", message, user=user, after_commit=True)
