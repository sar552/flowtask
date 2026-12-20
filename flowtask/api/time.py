"""Time tracking: one running timer per user, elapsed time always from server timestamps."""

import frappe
from frappe import _
from frappe.utils import add_days, cint, get_datetime, getdate, now_datetime

from flowtask.permissions import is_manager, is_staff


def _require_staff():
	if not is_staff():
		frappe.throw(_("Only developers and managers can track time"), frappe.PermissionError)


def _lock_user():
	# serialises start/stop for one user so two tabs cannot start two timers
	frappe.db.sql("select name from `tabUser` where name = %s for update", frappe.session.user)


def _running():
	rows = frappe.get_list(
		"FlowTask Time Entry",
		filters={"user": frappe.session.user, "is_running": 1},
		fields=["name", "task", "started_at", "note"],
		page_length=1,
	)
	return rows[0] if rows else None


@frappe.whitelist()
def get_timer():
	_require_staff()
	entry = _running()
	if entry:
		entry["task_title"] = frappe.db.get_value("FlowTask Task", entry.task, "title")
	return {"entry": entry, "now": now_datetime()}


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
	return {"entry": None, "now": now_datetime(), "stopped": stopped.as_dict() if stopped else None}


@frappe.whitelist(methods=["POST"])
def add_entry(task: str, minutes: int, date: str | None = None, note: str | None = None):
	_require_staff()
	minutes = cint(minutes)
	if minutes <= 0:
		frappe.throw(_("Enter the minutes spent"))
	day = getdate(date) if date else getdate()
	started = get_datetime(f"{day} 09:00:00")
	doc = frappe.new_doc("FlowTask Time Entry")
	doc.update(
		{
			"task": task,
			"user": frappe.session.user,
			"source": "Manual",
			"is_running": 0,
			"started_at": started,
			"ended_at": started + __import__("datetime").timedelta(minutes=minutes),
			"note": note,
		}
	)
	doc.insert()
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
		fields=["name", "task", "user", "source", "started_at", "ended_at", "minutes", "note"],
		order_by="started_at desc",
		page_length=500,
	)
	titles = {}
	tasks = list({r.task for r in rows})
	if tasks:
		titles = {t.name: t.title for t in frappe.get_list("FlowTask Task", filters={"name": ["in", tasks]}, fields=["name", "title"], page_length=500)}
	for r in rows:
		r["task_title"] = titles.get(r.task)
	return rows
