# Copyright (c) 2026, ArtGlass and contributors
# For license information, please see license.txt

import json

import frappe
from frappe import _
from frappe.model.document import Document


class FlowTaskSavedView(Document):
	def validate(self):
		self.title = (self.title or "").strip()
		try:
			query = json.loads(self.query or "{}")
		except ValueError:
			frappe.throw(_("Invalid view"))
		if not isinstance(query, dict):
			frappe.throw(_("Invalid view"))
