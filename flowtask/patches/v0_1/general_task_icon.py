"""General Task used a plain circle, which looked like a second checkbox next to the status
circle (audit A-19). Switch it to the clipboard icon unless a manager already chose another."""

import frappe


def execute():
	if frappe.db.get_value("FlowTask Task Type", "General Task", "icon") == "circle":
		frappe.db.set_value("FlowTask Task Type", "General Task", "icon", "clipboard", update_modified=False)
