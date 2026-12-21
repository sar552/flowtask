# Copyright (c) 2026, ArtGlass and contributors
# For license information, please see license.txt

import frappe
from frappe.model.document import Document


class FlowTaskFollower(Document):
	pass


def on_doctype_update():
	"""Index for the permission predicate (run by Frappe when this DocType is synced)."""
	frappe.db.add_index("FlowTask Follower", ["user", "parent"], "user_parent")
