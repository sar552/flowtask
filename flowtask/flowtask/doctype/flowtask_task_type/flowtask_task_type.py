# Copyright (c) 2026, ArtGlass and contributors
# For license information, please see license.txt

import frappe
from frappe import _
from frappe.model.document import Document

CORE_TYPES = ("General Task", "Personal Task")


class FlowTaskTaskType(Document):
	def validate(self):
		if self.name in CORE_TYPES and self.disabled:
			frappe.throw(_("{0} is needed by FlowTask and cannot be disabled").format(_(self.name)))

	def on_trash(self):
		if self.name in CORE_TYPES:
			frappe.throw(_("{0} is needed by FlowTask and cannot be deleted").format(_(self.name)))
