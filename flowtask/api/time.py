"""Time tracking: one running timer per user, elapsed time always from server timestamps."""

from datetime import datetime, timedelta

import frappe
from frappe import _
from frappe.utils import add_days, cint, get_datetime, getdate, now_datetime

from flowtask.permissions import is_manager, works_tasks


def _require_staff():
	if not works_tasks():
		frappe.throw(_("Only developers and managers can track time"), frappe.PermissionError)


def _lock_user():
	# serialises start/stop for one user so two tabs cannot start two timers
	frappe.db.sql("select name from `tabUser` where name = %s for update", frappe.session.user)


def _running():
	rows = frappe.get_list(
		"FlowTask Time Entry",
		filters={"user": frappe.session.user, "is_running": 1},
		fields=["name", "task", "started_at", "note"],
		limit=1,
	)
	return rows[0] if rows else None


def _to_review():
	"""The user's stopped entries that ran longer than a day and still wait for a check."""
	rows = frappe.get_list(
		"FlowTask Time Entry",
		filters={"user": frappe.session.user, "needs_review": 1, "is_running": 0},
		fields=["name", "task", "started_at", "ended_at", "minutes"],
		order_by="started_at desc",
		limit=20,
	)
	for row in rows:
		row["task_title"] = frappe.db.get_value("FlowTask Task", row.task, "title")
	return rows


@frappe.whitelist()
def get_timer():
	_require_staff()
	entry = _running()
	if entry:
		entry["task_title"] = frappe.db.get_value("FlowTask Task", entry.task, "title")
	return {"entry": entry, "now": now_datetime(), "review": _to_review()}


def _stop(entry_name):
	doc = frappe.get_doc("FlowTask Time Entry", entry_name)
	doc.check_permission("write")
	doc.is_running = 0
	doc.ended_at = now_datetime()
	doc.save()
	return doc


@frappe.whitelist(methods=["POST"])
def start_timer(task: str, note: str | None = None):
	_require_staff()
	_lock_user()
	frappe.get_doc("FlowTask Task", task).check_permission("read")
	current = _running()
	if current:
		if current.task == task:
			return get_timer()
		_stop(current.name)
	doc = frappe.new_doc("FlowTask Time Entry")
	doc.update({"task": task, "user": frappe.session.user, "is_running": 1, "started_at": now_datetime(), "source": "Timer", "note": note})
	doc.insert()
	return get_timer()


@frappe.whitelist(methods=["POST"])
def stop_timer():
	_require_staff()
	_lock_user()
	current = _running()
	stopped = _stop(current.name) if current else None
	return {
		"entry": None,
		"now": now_datetime(),
		"stopped": stopped.as_dict() if stopped else None,
		"review": _to_review(),
	}


@frappe.whitelist(methods=["POST"])
def add_entry(task: str, minutes: int, date: str | None = None, note: str | None = None):
	_require_staff()
	minutes = cint(minutes)
	if minutes <= 0:
		frappe.throw(_("Enter the minutes spent"))
	day = getdate(date) if date else getdate()
	if day > getdate():
		frappe.throw(_("Time cannot be recorded for a future date"))
	started = get_datetime(f"{day} 09:00:00")
	doc = frappe.new_doc("FlowTask Time Entry")
	doc.update(
		{
			"task": task,
			"user": frappe.session.user,
			"source": "Manual",
			"is_running": 0,
			"started_at": started,
			"ended_at": started + timedelta(minutes=minutes),
			"note": note,
		}
	)
	doc.insert()
	result = doc.as_dict()
	running = _running()
	# the same hours may be counted twice: say so, the user decides
	result["overlaps_timer"] = bool(running and day == getdate() and running.task == task)
	return result


@frappe.whitelist(methods=["POST"])
def update_entry(
	name: str,
	minutes: int | None = None,
	date: str | None = None,
	note: str | None = None,
	task: str | None = None,
):
	"""Corrects one of your own stopped entries; a corrected entry no longer needs review."""
	_require_staff()
	doc = frappe.get_doc("FlowTask Time Entry", name)
	doc.check_permission("write")
	if doc.is_running:
		frappe.throw(_("Stop the timer before changing this entry"))
	started = get_datetime(doc.started_at)
	if date:
		day = getdate(date)
		if day > getdate():
			frappe.throw(_("Time cannot be recorded for a future date"))
		started = datetime.combine(day, started.time())
	if minutes is not None:
		minutes = cint(minutes)
		if minutes <= 0:
			frappe.throw(_("Enter the minutes spent"))
	else:
		minutes = doc.minutes
	doc.started_at = started
	doc.ended_at = started + timedelta(minutes=minutes)
	if note is not None:
		doc.note = note
	if task:
		doc.task = task
	doc.needs_review = 0
	doc.save()
	return doc.as_dict()


@frappe.whitelist(methods=["POST"])
def delete_entry(name: str):
	_require_staff()
	frappe.delete_doc("FlowTask Time Entry", name)
	return {"ok": True}


@frappe.whitelist()
def entries(task: str | None = None, start: str | None = None, end: str | None = None, user: str | None = None):
	"""Time entries of one task, or the user's work history between two dates."""
	_require_staff()
	filters = [["is_running", "=", 0]]
	if task:
		frappe.get_doc("FlowTask Task", task).check_permission("read")
		filters.append(["task", "=", task])
	else:
		start = getdate(start) if start else add_days(getdate(), -6)
		end = getdate(end) if end else getdate()
		filters += [["started_at", ">=", f"{start} 00:00:00"], ["started_at", "<=", f"{end} 23:59:59"]]
		target = user if (user and is_manager()) else frappe.session.user
		filters.append(["user", "=", target])
	rows = frappe.get_list(
		"FlowTask Time Entry",
		filters=filters,
		fields=["name", "task", "user", "source", "started_at", "ended_at", "minutes", "note", "needs_review"],
		order_by="started_at desc",
		limit=500,
	)
	titles = {}
	tasks = list({r.task for r in rows})
	if tasks:
		titles = {t.name: t.title for t in frappe.get_list("FlowTask Task", filters={"name": ["in", tasks]}, fields=["name", "title"], limit=500)}
	for r in rows:
		r["task_title"] = titles.get(r.task)
	return rows
