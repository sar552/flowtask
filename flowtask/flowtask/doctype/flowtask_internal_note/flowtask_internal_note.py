# Copyright (c) 2026, ArtGlass and contributors
# For license information, please see license.txt

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import now_datetime


class FlowTaskInternalNote(Document):
	def validate(self):
		self.content = (self.content or "").strip()
		if not self.content:
			frappe.throw(_("Write something first"))
		if len(self.content) > 20000:
			frappe.throw(_("The text is too long"))
		if not self.is_new():
			if self.owner != frappe.session.user and frappe.session.user != "Administrator":
				frappe.throw(_("Only the author can edit this"), frappe.PermissionError)
			if self.has_value_changed("task"):
				frappe.throw(_("The task cannot be changed"), frappe.PermissionError)
			if self.has_value_changed("content"):
				self.edited_on = now_datetime()
