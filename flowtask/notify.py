"""Notifications and real-time events.

One call per event: `notify(task, event, recipients)`. Delivery goes through
channels; in-app (Frappe Notification Log) and email ship with the app, more
channels (Raven, Telegram, ...) plug in through the `flowtask_notification_channels`
hook: a list of dotted paths to `fn(user, task, event, subject, actor, lang)`.
"""

import frappe
from frappe import _
from frappe.utils import escape_html, get_fullname, get_url, strip_html

from flowtask.permissions import can_read_task, is_staff, staff_users, user_teams

# event -> the preference switch that controls it
EVENT_PREFERENCE = {
	"new_request": "notify_assignment",
	"assigned": "notify_assignment",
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
	cache = frappe.local.__dict__.setdefault("flowtask_prefs_cache", {})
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


def notify(task, event: str, recipients, actor: str | None = None, extra: str | None = None, staff_only=False):
	"""Deliver one event to each recipient who may read the task, except the actor."""
	actor = actor or frappe.session.user
	seen = set()
	for user in recipients:
		if not user or user in seen or user == actor or user in ("Guest",):
			continue
		seen.add(user)
		if staff_only and not is_staff(user):
			continue
		if not can_read_task(task, user) or not _allowed(user, event):
			continue
		lang = user_language(user)
		subject = _subject(task, event, actor, lang, extra)
		for channel in _channels():
			try:
				channel(user=user, task=task, event=event, subject=subject, actor=actor, lang=lang)
			except Exception:
				frappe.log_error(title=f"FlowTask notification channel failed: {getattr(channel, '__name__', channel)}")


def _channels():
	channels = [in_app_channel, email_channel]
	for path in frappe.get_hooks("flowtask_notification_channels") or []:
		channels.append(frappe.get_attr(path))
	return channels


def in_app_channel(user, task, event, subject, actor, lang):
	from frappe.desk.doctype.notification_log.notification_log import enqueue_create_notification

	enqueue_create_notification(
		[user],
		{
			"type": "Alert",
			"document_type": "FlowTask Task",
			"document_name": task.name,
			"subject": subject,
			"from_user": actor,
			"link": f"/flowtask/task/{task.name}",
		},
	)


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
		subject=strip_html(subject),
		message=f"<p>{subject}</p><p><a href='{link}'>{escape_html(_('Open task', lang=lang))}</a></p>",
		reference_doctype="FlowTask Task",
		reference_name=task.name,
		delayed=True,
	)


def triage_recipients(task) -> list[str]:
	"""Who hears about a new request: team default assignee, else settings default, else the team, else all staff."""
	settings = frappe.get_cached_doc("FlowTask Settings")
	if task.team:
		team = frappe.db.get_value("FlowTask Team", task.team, ["default_assignee", "lead"], as_dict=True) or {}
		if team.get("default_assignee"):
			return [team["default_assignee"]]
		if settings.default_assignee:
			return [settings.default_assignee]
		members = frappe.get_all(
			"FlowTask Team Member", filters={"parent": task.team, "parenttype": "FlowTask Team"}, pluck="user"
		)
		return list({*members, team.get("lead")} - {None})
	if settings.default_assignee:
		return [settings.default_assignee]
	return list(staff_users())


# ---------------------------------------------------------------- real-time


def audience(task, staff_only=False) -> list[str]:
	"""Users who may read the task right now (for real-time pushes)."""
	people = {task.owner, task.get("assigned_to"), task.get("requested_by")}
	people.update(r.user for r in task.get("followers") or [])
	if task.get("visibility") != "Private":
		for user, lvl in staff_users().items():
			if lvl == "manager" or not task.get("team") or task.get("team") in user_teams(user):
				people.add(user)
	people.discard(None)
	out = []
	for user in people:
		if staff_only and not is_staff(user):
			continue
		if can_read_task(task, user):
			out.append(user)
	return out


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
