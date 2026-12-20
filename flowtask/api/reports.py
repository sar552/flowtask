"""Reports for developers and managers, computed from permission-filtered rows only."""

from collections import Counter, defaultdict

import frappe
from frappe import _
from frappe.utils import add_days, date_diff, get_datetime, getdate, nowdate

from flowtask.permissions import OPEN_STATUSES, is_staff, staff_users


def _range(period: str, start: str | None, end: str | None):
	today = getdate(nowdate())
	if period == "today":
		return today, today
	if period == "week":
		return add_days(today, -today.weekday()), today
	if period == "month":
		return today.replace(day=1), today
	start, end = getdate(start or today), getdate(end or today)
	if end < start:
		start, end = end, start
	if date_diff(end, start) > 366:
		frappe.throw(_("The date range is too long"))
	return start, end


@frappe.whitelist()
def summary(period: str = "week", start: str | None = None, end: str | None = None):
	if not is_staff():
		frappe.throw(_("Only developers and managers can see reports"), frappe.PermissionError)
	start, end = _range(period, start, end)
	s, e = f"{start} 00:00:00", f"{end} 23:59:59"
	today = str(getdate(nowdate()))
	base = [["archived", "=", 0], ["visibility", "=", "Standard"]]

	open_rows = frappe.get_list(
		"FlowTask Task",
		filters=base + [["status", "in", list(OPEN_STATUSES)]],
		fields=["name", "priority", "project", "assigned_to", "due_date"],
		page_length=20000,
	)
	completed = frappe.get_list(
		"FlowTask Task",
		filters=base + [["status", "=", "Done"], ["completed_on", ">=", s], ["completed_on", "<=", e]],
		fields=["name", "creation", "completed_on", "assigned_to", "project"],
		page_length=20000,
	)
	created = frappe.get_list(
		"FlowTask Task",
		filters=base + [["creation", ">=", s], ["creation", "<=", e]],
		fields=["name", "creation", "requested_by", "department", "owner"],
		page_length=20000,
	)

	hours = [
		(get_datetime(r.completed_on) - get_datetime(r.creation)).total_seconds() / 3600
		for r in completed
		if r.completed_on
	]
	staff = staff_users()

	per_day = defaultdict(lambda: {"created": 0, "completed": 0})
	day = start
	while day <= end:
		per_day[str(day)]
		day = add_days(day, 1)
	for r in created:
		per_day[str(getdate(r.creation))]["created"] += 1
	for r in completed:
		per_day[str(getdate(r.completed_on))]["completed"] += 1

	by_dev = defaultdict(lambda: {"open": 0, "completed": 0, "overdue": 0})
	for r in open_rows:
		if r.assigned_to:
			by_dev[r.assigned_to]["open"] += 1
			if r.due_date and str(r.due_date) < today:
				by_dev[r.assigned_to]["overdue"] += 1
	for r in completed:
		if r.assigned_to:
			by_dev[r.assigned_to]["completed"] += 1

	projects = Counter(r.project for r in open_rows if r.project)
	project_names = {}
	if projects:
		project_names = {
			p.name: {"name": p.name, "project_name": p.project_name, "color": p.color}
			for p in frappe.get_list(
				"FlowTask Project", filters={"name": ["in", list(projects)]}, fields=["name", "project_name", "color"]
			)
		}

	departments = Counter(
		(r.department or _("No department")) for r in created if r.requested_by and r.requested_by not in staff
	)

	time_rows = frappe.get_list(
		"FlowTask Time Entry",
		filters=[["is_running", "=", 0], ["started_at", ">=", s], ["started_at", "<=", e]],
		fields=["user", {"SUM": "minutes", "as": "minutes"}],
		group_by="user",
	)

	from flowtask.api.tasks import user_cards

	return {
		"range": {"start": str(start), "end": str(end)},
		"open": len(open_rows),
		"completed": len(completed),
		"overdue": sum(1 for r in open_rows if r.due_date and str(r.due_date) < today),
		"unassigned": sum(1 for r in open_rows if not r.assigned_to),
		"avg_completion_hours": round(sum(hours) / len(hours), 1) if hours else None,
		"tracked_minutes": int(sum(r.minutes or 0 for r in time_rows)),
		"tracked_by_user": {r.user: int(r.minutes or 0) for r in time_rows},
		"by_priority": dict(Counter(r.priority or "No Priority" for r in open_rows)),
		"by_project": [
			{**project_names.get(k, {"name": k, "project_name": k, "color": None}), "open": v}
			for k, v in projects.most_common(12)
		],
		"by_developer": [{"user": k, **v} for k, v in sorted(by_dev.items(), key=lambda kv: -kv[1]["open"])],
		"per_day": [{"date": k, **v} for k, v in sorted(per_day.items())],
		"by_department": [{"department": k, "count": v} for k, v in departments.most_common(12)],
		"users": user_cards(set(by_dev) | {r.user for r in time_rows}),
	}
