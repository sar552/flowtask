"""Who may see and change what in FlowTask.

Every API and every desk/REST access goes through these functions: the
`has_permission` hooks decide single documents, the
`*_query_conditions` hooks decide every list query.
"""

import frappe
from frappe.utils import get_datetime_in_timezone, get_system_timezone, getdate

REQUESTER = "FlowTask Requester"
DEVELOPER = "FlowTask Developer"
MANAGER = "FlowTask Manager"
SYSTEM_MANAGER = "System Manager"
FLOWTASK_ROLES = (REQUESTER, DEVELOPER, MANAGER)

OPEN_STATUSES = ("Inbox", "To Do", "In Progress", "Waiting", "In Review")
CLOSED_STATUSES = ("Done", "Cancelled")


def _cache() -> dict:
	if not hasattr(frappe.local, "flowtask_perm_cache"):
		frappe.local.flowtask_perm_cache = {}
	return frappe.local.flowtask_perm_cache


def access_level(user: str | None = None) -> str | None:
	"""'manager', 'developer', 'requester' or None for users without FlowTask access."""
	user = user or frappe.session.user
	if user == "Administrator":
		return "manager"
	if user == "Guest":
		return None
	key = ("level", user)
	cache = _cache()
	if key not in cache:
		# Only FlowTask roles grant FlowTask access. System Manager keeps its Desk rights
		# (DocPerms) but sees no tasks, notes or time unless it is also given a FlowTask role.
		roles = set(frappe.get_roles(user))
		if MANAGER in roles:
			cache[key] = "manager"
		elif DEVELOPER in roles:
			cache[key] = "developer"
		elif REQUESTER in roles:
			cache[key] = "requester"
		else:
			cache[key] = None
	return cache[key]


def is_staff(user: str | None = None) -> bool:
	return access_level(user) in ("manager", "developer")


def is_manager(user: str | None = None) -> bool:
	return access_level(user) == "manager"


def has_app_access(user: str | None = None) -> bool:
	return access_level(user) is not None


def user_teams(user: str) -> list[str]:
	key = ("teams", user)
	cache = _cache()
	if key not in cache:
		member_of = frappe.get_all(
			"FlowTask Team Member", filters={"user": user, "parenttype": "FlowTask Team"}, pluck="parent"
		)
		leads = frappe.get_all("FlowTask Team", filters={"lead": user, "disabled": 0}, pluck="name")
		active = set(
			frappe.get_all("FlowTask Team", filters={"name": ["in", member_of or [""]], "disabled": 0}, pluck="name")
		)
		cache[key] = sorted(active | set(leads))
	return cache[key]


def team_people(team: str) -> set[str]:
	"""Members and lead of an enabled team, in two queries (empty for a disabled team)."""
	key = ("team_people", team)
	cache = _cache()
	if key not in cache:
		row = frappe.db.get_value("FlowTask Team", {"name": team, "disabled": 0}, "lead")
		people = set()
		if frappe.db.exists("FlowTask Team", {"name": team, "disabled": 0}):
			people = set(
				frappe.get_all("FlowTask Team Member", filters={"parent": team, "parenttype": "FlowTask Team"}, pluck="user")
			)
			if row:
				people.add(row)
		cache[key] = people
	return cache[key]


def staff_users() -> dict[str, str]:
	"""Enabled users with developer or manager access: {user: level}."""
	key = ("staff",)
	cache = _cache()
	if key not in cache:
		rows = frappe.get_all(
			"Has Role",
			filters={"role": ["in", [DEVELOPER, MANAGER]], "parenttype": "User"},
			fields=["parent", "role"],
		)
		enabled = set(
			frappe.get_all(
				"User",
				filters={"name": ["in", list({r.parent for r in rows}) or [""]], "enabled": 1, "user_type": "System User"},
				pluck="name",
			)
		)
		levels: dict[str, str] = {}
		for r in rows:
			if r.parent not in enabled or r.parent in ("Administrator", "Guest"):
				continue
			lvl = "manager" if r.role == MANAGER else "developer"
			if levels.get(r.parent) != "manager":
				levels[r.parent] = lvl
		cache[key] = levels
	return cache[key]


def _followers(doc) -> list[str]:
	rows = doc.get("followers") or []
	return [r.get("user") if isinstance(r, dict) else r.user for r in rows]


def can_read_task(doc, user: str | None = None) -> bool:
	user = user or frappe.session.user
	lvl = access_level(user)
	if not lvl:
		return False
	if user == "Administrator":
		return True
	followers = _followers(doc)
	personal_circle = user in (doc.get("owner"), doc.get("assigned_to")) or user in followers
	if doc.get("visibility") == "Private":
		return personal_circle
	if lvl == "manager":
		return True
	if lvl == "developer":
		if personal_circle or user == doc.get("requested_by"):
			return True
		return not doc.get("team") or doc.get("team") in user_teams(user)
	# requester
	return personal_circle or user == doc.get("requested_by")


def in_task_team(doc, user: str) -> bool:
	return not doc.get("team") or doc.get("team") in user_teams(user)


# Who a task belongs to, as the database has it.
OWNERSHIP_FIELDS = ("name", "owner", "assigned_to", "assigned_by", "requested_by", "team", "visibility")


def _stored(doc):
	"""The task as saved: rights follow whom the task belongs to now, never what an unsaved edit
	says (otherwise putting yourself in "Assigned To" would hand you the task). List rows already
	come from the database and are used as they are."""
	if isinstance(doc, dict) or doc.is_new() or not doc.get("name"):
		return doc
	return frappe.db.get_value("FlowTask Task", doc.name, OWNERSHIP_FIELDS, as_dict=True) or doc


def _can_write(doc, user: str, d) -> bool:
	if not can_read_task(doc, user):
		return False
	if user == "Administrator":
		return True
	if d.get("visibility") == "Private":
		return user in (d.get("owner"), d.get("assigned_to"))
	lvl = access_level(user)
	if lvl == "manager":
		return True
	if lvl == "developer":
		if d.get("assigned_to"):
			# a task given to someone is theirs and the giver's: other developers only read and comment
			return user in (d.get("assigned_to"), d.get("assigned_by"), d.get("owner"), d.get("requested_by"))
		return user in (d.get("owner"), d.get("requested_by")) or in_task_team(d, user)
	return user in (d.get("owner"), d.get("requested_by"))


def can_write_task(doc, user: str | None = None) -> bool:
	"""Whether the user may save the task at all. Field-level rules live in the controller.

	Following a task gives read access (and comments), never edit rights. A developer edits an
	unassigned task of their own teams, or one they created or requested; once it is assigned,
	only the assignee, whoever gave it to them, its author and requester, and managers.
	"""
	user = user or frappe.session.user
	return _can_write(doc, user, _stored(doc))


def can_work_task(doc, user: str | None = None) -> bool:
	"""Whether the user may move the task through its statuses (accept, start, wait, review,
	complete, reopen). An assigned task is worked by its assignee alone; the giver and managers
	plan it (reassign, dates, priority, text) and may cancel it."""
	user = user or frappe.session.user
	if not is_staff(user):
		return False
	d = _stored(doc)
	if not _can_write(doc, user, d):
		return False
	if user == "Administrator":
		return True
	return not d.get("assigned_to") or d.get("assigned_to") == user


def row_rights(row, user: str | None = None) -> tuple[bool, bool]:
	"""can_write_task and can_work_task for a list row, which is already the saved state: no queries."""
	user = user or frappe.session.user
	write = _can_write(row, user, row)
	assignee = row.get("assigned_to")
	work = write and is_staff(user) and (user == "Administrator" or not assignee or assignee == user)
	return write, work


# ---------------------------------------------------------------- hooks: single documents


def task_has_permission(doc, ptype=None, user=None, debug=False):
	user = user or frappe.session.user
	if ptype == "create":
		return has_app_access(user)
	if ptype in ("write", "submit", "cancel", "amend"):
		return can_write_task(doc, user)
	if ptype == "delete":
		# tasks are archived, not deleted; only the framework superuser may remove one (with its history)
		return user == "Administrator"
	if ptype == "share":
		return False
	return can_read_task(doc, user)


def _task_for(child) -> object | None:
	if not child.get("task"):
		return None
	try:
		return frappe.get_lazy_doc("FlowTask Task", child.get("task"))
	except frappe.DoesNotExistError:
		frappe.clear_last_message()
		return None


def comment_has_permission(doc, ptype=None, user=None, debug=False):
	user = user or frappe.session.user
	task = _task_for(doc)
	if not task or not can_read_task(task, user):
		return False
	if ptype in ("write", "delete"):
		return user == "Administrator" or doc.get("owner") == user or (doc.is_new() and ptype == "write")
	return True


def internal_note_has_permission(doc, ptype=None, user=None, debug=False):
	user = user or frappe.session.user
	if not is_staff(user):
		return False
	task = _task_for(doc)
	if not task or not can_read_task(task, user):
		return False
	if ptype in ("write", "delete"):
		return user == "Administrator" or doc.get("owner") == user or doc.is_new()
	return True


def activity_has_permission(doc, ptype=None, user=None, debug=False):
	user = user or frappe.session.user
	task = _task_for(doc)
	if not task or not can_read_task(task, user):
		return False
	if doc.get("is_internal") and not is_staff(user):
		return False
	if ptype in ("write", "delete"):
		return user == "Administrator"
	return True


def time_entry_has_permission(doc, ptype=None, user=None, debug=False):
	user = user or frappe.session.user
	if not is_staff(user):
		return False
	if doc.get("user") == user or doc.is_new():
		return True
	return ptype in ("read", "select", "report") and is_manager(user)


def project_has_permission(doc, ptype=None, user=None, debug=False):
	user = user or frappe.session.user
	lvl = access_level(user)
	if lvl == "manager":
		return True
	if lvl != "developer":
		return False
	if ptype == "create":
		return True
	members = [r.get("user") if isinstance(r, dict) else r.user for r in (doc.get("members") or [])]
	in_circle = user in (doc.get("owner"), doc.get("project_owner")) or user in members
	if ptype in ("write", "delete"):
		return in_circle
	if in_circle:
		return True
	if doc.get("visibility") == "Members":
		return False
	# "Team" projects of a team are visible to that team only; without a team, to every developer
	return not doc.get("team") or doc.get("team") in user_teams(user)


# ---------------------------------------------------------------- hooks: list queries


def task_condition_sql(user: str, alias: str = "`tabFlowTask Task`") -> str:
	"""SQL condition limiting FlowTask Task rows to those the user may read."""
	lvl = access_level(user)
	if user == "Administrator":
		return ""
	if not lvl:
		return "1=0"
	u = frappe.db.escape(user)
	follower = (
		f"{alias}.name in (select ftf.parent from `tabFlowTask Follower` ftf"
		f" where ftf.user = {u} and ftf.parenttype = 'FlowTask Task')"
	)
	circle = f"({alias}.owner = {u} or {alias}.assigned_to = {u} or {follower})"
	private = f"({alias}.visibility = 'Private' and {circle})"
	standard = f"ifnull({alias}.visibility, 'Standard') != 'Private'"
	if lvl == "manager":
		return f"(({standard}) or {private})"
	if lvl == "developer":
		teams = user_teams(user)
		team_sql = f"ifnull({alias}.team, '') = ''"
		if teams:
			team_sql += f" or {alias}.team in ({', '.join(frappe.db.escape(t) for t in teams)})"
		return (
			f"(({standard} and ({team_sql} or {circle} or {alias}.requested_by = {u})) or {private})"
		)
	return f"(({standard} and ({circle} or {alias}.requested_by = {u})) or {private})"


def task_query_conditions(user=None, doctype=None):
	return task_condition_sql(user or frappe.session.user)


def _via_task(user: str, table: str, extra: str = "") -> str:
	if user == "Administrator":
		return ""
	cond = task_condition_sql(user, alias="ftt")
	inner = "select ftt.name from `tabFlowTask Task` ftt" + (f" where {cond}" if cond else "")
	sql = f"`{table}`.task in ({inner})"
	return f"({sql}{extra})"


def comment_query_conditions(user=None, doctype=None):
	user = user or frappe.session.user
	return _via_task(user, "tabFlowTask Comment")


def internal_note_query_conditions(user=None, doctype=None):
	user = user or frappe.session.user
	if not is_staff(user):
		return "1=0"
	return _via_task(user, "tabFlowTask Internal Note")


def activity_query_conditions(user=None, doctype=None):
	user = user or frappe.session.user
	extra = "" if is_staff(user) else " and ifnull(`tabFlowTask Activity`.is_internal, 0) = 0"
	return _via_task(user, "tabFlowTask Activity", extra)


def time_entry_query_conditions(user=None, doctype=None):
	user = user or frappe.session.user
	if user == "Administrator" or is_manager(user):
		return ""
	return f"`tabFlowTask Time Entry`.user = {frappe.db.escape(user)}"


def project_query_conditions(user=None, doctype=None):
	user = user or frappe.session.user
	lvl = access_level(user)
	if user == "Administrator" or lvl == "manager":
		return ""
	if lvl != "developer":
		return "1=0"
	u = frappe.db.escape(user)
	t = "`tabFlowTask Project`"
	member = (
		f"exists (select 1 from `tabFlowTask Project Member` fpm where fpm.parent = {t}.name"
		f" and fpm.parenttype = 'FlowTask Project' and fpm.user = {u})"
	)
	teams = user_teams(user)
	team_sql = f"ifnull({t}.team, '') = ''"
	if teams:
		team_sql += f" or {t}.team in ({', '.join(frappe.db.escape(x) for x in teams)})"
	visible = f"(ifnull({t}.visibility, 'Team') != 'Members' and ({team_sql}))"
	return f"({visible} or {t}.owner = {u} or {t}.project_owner = {u} or {member})"


def user_today():
	"""The user's calendar day: their own time zone, the site's when they have none (spec §18).
	The browser counts days the same way, so Today and Overdue agree on both sides."""
	user = frappe.session.user
	zone = frappe.db.get_value("User", user, "time_zone") if user and user != "Guest" else None
	return getdate(get_datetime_in_timezone(zone or get_system_timezone()))
