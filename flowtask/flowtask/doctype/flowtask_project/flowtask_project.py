# Copyright (c) 2026, ArtGlass and contributors
# For license information, please see license.txt

import frappe
from frappe import _
from frappe.model.document import Document

from flowtask.permissions import is_staff, works_tasks


class FlowTaskProject(Document):
	def validate(self):
		self.project_name = (self.project_name or "").strip()
		if not self.project_owner:
			self.project_owner = frappe.session.user
		if self.project_owner != "Administrator" and not is_staff(self.project_owner):
			frappe.throw(_("{0} is not a developer or manager").format(self.project_owner))
		if self.color and not (self.color.startswith("#") and len(self.color) in (4, 7)):
			frappe.throw(_("Color must look like #5B5BD6"))
		if self.start_date and self.target_date and self.target_date < self.start_date:
			frappe.throw(_("The target date is before the start date"))
		seen = set()
		rows = []
		for row in self.members:
			if row.user and row.user not in seen:
				if not works_tasks(row.user):  # workers may be members: they see the project's tasks given to them
					frappe.throw(_("{0} is not a developer or manager").format(row.user))
				seen.add(row.user)
				rows.append(row)
		self.members = rows
