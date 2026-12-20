"""Optimistic locking for task writes that do not say which version they edited.

The app sends the task's `modified` with every change, so a stale write is refused (TimestampMismatchError).
A direct API or REST call without it used to be last-writer-wins. Now:

* Plain fields (status, priority, dates, assignee, project, ...) stay simple "set" calls: a save changes
  only the fields it sends, so nobody else's change to another field is lost.
* Fields that hold someone's work as a whole (CONTENT_FIELDS) need a known base: the version this
  user last read through FlowTask (remembered by `remember`). If such a field changed after that read,
  or the user never read the task, the write is refused and the caller is told to reload it or send
  `modified`. Filling a field that is still empty needs no base: nobody's work can be lost by it,
  so older clients that create a task and then add its description or followers keep working.
"""

import hashlib
import json

import frappe
from frappe import _
from frappe.utils import cint, strip_html

CONTENT_FIELDS = ("title", "description", "checklist", "followers")
SEEN_TTL = 7 * 24 * 3600

# Frappe's generic write paths. Desk's form (frappe.desk.form.save.savedocs) always sends the whole
# document with `modified`, so Frappe's own check already covers it.
GENERIC_PATHS = ("/api/resource/", "/api/v2/document/")
GENERIC_METHODS = ("frappe.client.set_value", "frappe.client.bulk_update")


def seen_key(user: str, name: str) -> str:
	return f"flowtask:seen:{user}:{name}"


def fingerprint(doc, field: str) -> str:
	if field == "checklist":
		value = [[r.title or "", cint(r.done)] for r in doc.get("checklist") or []]
	elif field == "followers":
		value = sorted(r.user for r in doc.get("followers") or [] if r.user)
	else:
		value = str(doc.get(field) or "")
	return hashlib.md5(json.dumps(value, ensure_ascii=False).encode()).hexdigest()


def remember(doc, user: str | None = None):
	"""Records what this user has just been shown, as the base for a later write without `modified`."""
	frappe.cache.set_value(
		seen_key(user or frappe.session.user, doc.name),
		{f: fingerprint(doc, f) for f in CONTENT_FIELDS},
		expires_in_sec=SEEN_TTL,
	)


def _empty(doc, field: str) -> bool:
	if field in ("checklist", "followers"):
		return not doc.get(field)
	raw = str(doc.get(field) or "")
	return not (strip_html(raw).strip() or "<img" in raw)  # a pasted picture alone is content too


def check(old, new, user: str | None = None):
	"""Refuses a write without a version that would replace content changed after this user read it."""
	changed = [f for f in CONTENT_FIELDS if fingerprint(old, f) != fingerprint(new, f) and not _empty(old, f)]
	if not changed:
		return
	seen = frappe.cache.get_value(seen_key(user or frappe.session.user, new.name))
	if not seen:
		frappe.throw(
			_("Open the task again before changing it, or send the version you edited."),
			frappe.TimestampMismatchError,
		)
	if any(seen.get(f) != fingerprint(old, f) for f in changed):
		frappe.throw(
			_("Someone else changed this task. The latest version is now shown."),
			frappe.TimestampMismatchError,
		)


def request_path() -> str:
	request = getattr(frappe.local, "request", None)
	return str(getattr(request, "path", "") or "")


def generic_write_without_version() -> bool:
	"""Whether this save comes through Frappe's REST/client API with no `modified` in the body."""
	path = request_path()
	if not (path.startswith(GENERIC_PATHS) or path.endswith(GENERIC_METHODS)):
		return False
	return not _sent_modified()


def _sent_modified() -> bool:
	data = frappe.local.form_dict or {}
	if data.get("modified"):
		return True
	for key in ("data", "doc"):
		value = data.get(key)
		if isinstance(value, str):
			try:
				value = json.loads(value)
			except ValueError:
				value = None
		if isinstance(value, dict) and value.get("modified"):
			return True
	return False
