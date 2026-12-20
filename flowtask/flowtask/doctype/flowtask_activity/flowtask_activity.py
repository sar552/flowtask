# Copyright (c) 2026, ArtGlass and contributors
# For license information, please see license.txt

import frappe
from frappe import _
from frappe.model.document import Document


class FlowTaskActivity(Document):
	def validate(self):
		# history is written by the task itself, never by a client request
		if not self.flags.from_flowtask:
			frappe.throw(_("Task history cannot be written directly"), frappe.PermissionError)

	def on_trash(self):
		if frappe.session.user != "Administrator":
			frappe.throw(_("Task history cannot be deleted"), frappe.PermissionError)
