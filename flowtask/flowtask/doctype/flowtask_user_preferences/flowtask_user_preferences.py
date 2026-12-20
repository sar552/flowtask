# Copyright (c) 2026, ArtGlass and contributors
# For license information, please see license.txt

import json

import frappe
from frappe import _
from frappe.model.document import Document


class FlowTaskUserPreferences(Document):
	def validate(self):
		if self.user != frappe.session.user and frappe.session.user != "Administrator":
			frappe.throw(_("Preferences belong to their user"), frappe.PermissionError)
		for field in ("favorite_projects", "list_columns"):
			value = self.get(field)
			if value:
				try:
					json.loads(value)
				except ValueError:
					frappe.throw(_("Invalid value"))
