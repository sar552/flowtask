# Copyright (c) 2026, ArtGlass and contributors
# For license information, please see license.txt

import frappe
from frappe import _
from frappe.model.document import Document

from flowtask.permissions import is_staff


class FlowTaskSettings(Document):
	def validate(self):
		if self.default_assignee and not is_staff(self.default_assignee):
			frappe.throw(_("{0} is not a developer or manager").format(self.default_assignee))
		self.workspace_name = (self.workspace_name or "").strip() or "FlowTask"
