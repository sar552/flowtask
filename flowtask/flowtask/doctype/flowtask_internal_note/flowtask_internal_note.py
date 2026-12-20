# Copyright (c) 2026, ArtGlass and contributors
# For license information, please see license.txt

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import now_datetime

from flowtask.realtime import publish_doc_update


class FlowTaskInternalNote(Document):
	def validate(self):
		self.content = (self.content or "").strip()
		# a comment may be only files: then it has no text, and readers see "Attached N files"
		# in their own language (`files_follow` is set while its first files are on the way)
		if not self.content and not (self.flags.files_follow or self.has_files()):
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
				# the first wording stays on record: an edit cannot quietly rewrite what was said
				before = self.get_doc_before_save()
				if before and not self.original_content:
					self.original_content = before.content

	def has_files(self) -> bool:
		return not self.is_new() and bool(
			frappe.db.exists("File", {"attached_to_doctype": self.doctype, "attached_to_name": self.name})
		)

	def notify_update(self):
		publish_doc_update(self)
