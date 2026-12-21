"""Install, migrate and uninstall steps. Creates roles and default task types only;
never inserts tasks or other demo data."""

import frappe

ROLES = {
	"FlowTask Requester": 0,  # desk access off: website users can be requesters too
	"FlowTask Worker": 1,  # does the tasks given to them, sees only their own tasks
	"FlowTask Developer": 1,
	"FlowTask Manager": 1,
}

TASK_TYPES = [
	# name, icon, color, personal, requester can pick, order
	("General Task", "clipboard", "#71717A", 0, 1, 10),
	("Bug", "bug", "#DC2626", 0, 1, 20),
	("Feature Request", "sparkles", "#5B5BD6", 0, 1, 30),
	("Improvement", "wand", "#2563EB", 0, 1, 40),
	("Support Request", "life-buoy", "#16A34A", 0, 1, 50),
	("Research", "flask", "#D97706", 0, 0, 60),
	("Personal Task", "user", "#71717A", 1, 0, 70),
]


def after_install():
	ensure_roles()
	ensure_task_types()
	frappe.db.commit()  # nosemgrep: install hooks run outside a request


def after_migrate():
	# roles only: default task types are seeded once at install, so a type a manager deleted
	# (for example "Research") does not come back on every migrate
	ensure_roles()


def ensure_roles():
	for role, desk_access in ROLES.items():
		if not frappe.db.exists("Role", role):
			frappe.get_doc({"doctype": "Role", "role_name": role, "desk_access": desk_access}).insert(
				ignore_permissions=True
			)
		elif not desk_access:
			frappe.db.set_value("Role", role, "desk_access", 0, update_modified=False)


def ensure_task_types():
	for name, icon, color, personal, requester, order in TASK_TYPES:
		if frappe.db.exists("FlowTask Task Type", name):
			continue
		frappe.get_doc(
			{
				"doctype": "FlowTask Task Type",
				"type_name": name,
				"icon": icon,
				"color": color,
				"is_personal": personal,
				"requester_can_select": requester,
				"sort_order": order,
			}
		).insert(ignore_permissions=True)


FLOWTASK_DOCTYPES = ("FlowTask Task", "FlowTask Comment", "FlowTask Internal Note", "FlowTask Project")


def before_uninstall():
	"""Removes what FlowTask left in core tables. The app's own doctypes go with the app."""
	frappe.db.delete("Notification Log", {"document_type": "FlowTask Task"})
	frappe.db.delete("Tag Link", {"document_type": ["in", FLOWTASK_DOCTYPES]})
	# private files on disk too, not only their File rows
	for name in frappe.get_all("File", filters={"attached_to_doctype": ["in", FLOWTASK_DOCTYPES]}, pluck="name"):
		frappe.delete_doc("File", name, ignore_permissions=True, force=True, delete_permanently=True)
	for role in ROLES:
		if frappe.db.exists("Role", role):
			frappe.delete_doc("Role", role, ignore_permissions=True, force=True)
