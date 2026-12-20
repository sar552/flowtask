"""Realtime rules shared by FlowTask documents.

Frappe's default `notify_update` also publishes `list_update` (document name and actor) to the
DocType room, whose subscription checks only DocType-level read: any employee could watch every
task, comment and note ID go by. FlowTask documents publish only `doc_update`, whose room needs
read access to that one document; the app sends its own per-user `flowtask` events.
"""

import frappe


def publish_doc_update(doc):
	frappe.publish_realtime(
		"doc_update",
		{"modified": doc.modified, "doctype": doc.doctype, "name": doc.name},
		doctype=doc.doctype,
		docname=doc.name,
		after_commit=True,
	)
