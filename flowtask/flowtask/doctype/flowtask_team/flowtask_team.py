# Copyright (c) 2026, ArtGlass and contributors
# For license information, please see license.txt

import frappe
from frappe import _
from frappe.model.document import Document

from flowtask.permissions import is_staff


class FlowTaskTeam(Document):
	def validate(self):
		seen = set()
		rows = []
		for row in self.members:
			if row.user and row.user not in seen:
				if not is_staff(row.user):
					frappe.throw(_("{0} is not a developer or manager").format(row.user))
				seen.add(row.user)
				rows.append(row)
		self.members = rows
		for field in ("lead", "default_assignee"):
			if self.get(field) and not is_staff(self.get(field)):
				frappe.throw(_("{0} is not a developer or manager").format(self.get(field)))
