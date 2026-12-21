"""Serves the FlowTask single-page app at /flowtask and /flowtask/<route>."""

import frappe
from frappe import _
from frappe.utils import cint, get_system_timezone, now_datetime

from flowtask.notify import SUPPORTED_LANGS
from flowtask.permissions import access_level, works_tasks

no_cache = 1


def get_context(context):
	if frappe.session.user == "Guest":
		frappe.local.flags.redirect_location = "/login?redirect-to=" + frappe.utils.quote(frappe.request.path)
		raise frappe.Redirect
	if not access_level():
		frappe.throw(_("You do not have access to FlowTask. Ask your administrator for a FlowTask role."), frappe.PermissionError)
	context.boot = get_boot()
	context.lang = context.boot["lang"]
	context.no_header = 1
	return context


@frappe.whitelist()
def get_boot_api():
	if not access_level():
		frappe.throw(_("You do not have access to FlowTask"), frappe.PermissionError)
	return get_boot()


def resolve_language(prefs_lang: str | None) -> str:
	if prefs_lang in SUPPORTED_LANGS:
		return prefs_lang
	user_lang = frappe.db.get_value("User", frappe.session.user, "language")
	if user_lang in SUPPORTED_LANGS:
		return user_lang
	return frappe.db.get_single_value("FlowTask Settings", "default_language") or "uz"


def get_boot() -> dict:
	from frappe.translate import get_translations_from_apps

	from flowtask.api.account import _prefs_doc, prefs_dict
	from flowtask.api.files import limits
	from flowtask.api.workspace import task_types

	user = frappe.session.user
	prefs = prefs_dict(_prefs_doc())
	lang = resolve_language(prefs.get("language"))
	info = frappe.db.get_value("User", user, ["full_name", "user_image", "email", "time_zone"], as_dict=True) or {}
	settings = frappe.get_cached_doc("FlowTask Settings")
	messages = {} if lang == "en" else get_translations_from_apps(lang, apps=["flowtask"])
	return {
		"user": {
			"name": user,
			"full_name": info.get("full_name") or user,
			"image": info.get("user_image"),
			"email": info.get("email"),
			"level": access_level(user),
			"desk": cint(frappe.db.get_value("User", user, "user_type") == "System User"),
		},
		"lang": lang,
		"messages": messages,
		"prefs": prefs,
		"settings": {
			"workspace_name": settings.workspace_name or "FlowTask",
			"requester_can_cancel": cint(settings.requester_can_cancel),
			"send_email_notifications": cint(settings.send_email_notifications),
		},
		"task_types": task_types(),
		"files": limits(),
		"timezone": info.get("time_zone") or get_system_timezone(),
		"server_now": str(now_datetime()),
		"csrf_token": frappe.sessions.get_csrf_token(),
		"site_name": frappe.local.site,
		"socketio_port": frappe.conf.socketio_port,
		# as in Frappe's own socket client: the separate socket.io port only behind `bench start`
		"dev_server": cint(frappe._dev_server),
		"start": first_screen(),
	}


def first_screen() -> dict:
	"""What every screen asks for first, sent with the page so the app opens without five more
	requests (A-21). Each part is the same function the app would call, with the same checks.
	A part that fails is left out, and the app asks for it the usual way."""
	from flowtask.api import account, tasks, time, workspace

	parts = {"counts": tasks.counts, "views": account.saved_views, "unread": account.unread_count}
	if works_tasks():
		parts["projects"] = lambda: workspace.list_projects(include_archived=0)
		parts["timer"] = time.get_timer
	out = {}
	for key, load in parts.items():
		try:
			out[key] = load()
		except Exception:
			frappe.clear_last_message()
			frappe.log_error(title=f"FlowTask: first screen data ({key})")
	# dates and decimals as the API would send them
	return frappe.parse_json(frappe.as_json(out))
