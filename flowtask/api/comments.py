"""Comments, internal notes and the task timeline."""

import json
import re

import frappe
from frappe import _
from frappe.utils import cint, get_datetime

from flowtask import notify as nt
from flowtask.permissions import access_level, can_read_task, can_see_internal, works_tasks

MENTION = re.compile(r"@\[[^\]\n]{1,80}\]\(([^)\s]{1,140})\)")


def mentioned_users(content: str) -> list[str]:
	return list(dict.fromkeys(MENTION.findall(content or "")))


def _task(name: str):
	"""The task, if the session user may read it. A missing task and a hidden one give the same
	answer, so nobody can probe which task numbers exist."""
	task = frappe.get_doc("FlowTask Task", name) if frappe.db.exists("FlowTask Task", name) else None
	if not task or not task.has_permission("read"):
		frappe.throw(_("Task {0} not found").format(name), frappe.DoesNotExistError)
	return task


def post_comment(task, content: str, notify_event: str | None = "comment", internal: bool = False, files_follow: bool = False):
	"""Creates a comment (or an internal note) as the session user and tells the right people."""
	doctype = "FlowTask Internal Note" if internal else "FlowTask Comment"
	people = mentioned_users(content)
	doc = frappe.new_doc(doctype)
	doc.task = task.name
	doc.content = content
	doc.mentions = json.dumps(people) if people else None
	doc.flags.files_follow = files_follow
	doc.insert()

	actor = frappe.session.user
	mentioned = [u for u in people if u != actor and can_read_task(task, u) and (not internal or can_see_internal(task, u))]
	if mentioned:
		nt.notify(task, "mention", mentioned, staff_only=internal)
	if notify_event:
		if internal:
			nt.notify(task, "note", [task.assigned_to], staff_only=True)
		else:
			others = [task.requested_by, task.owner, task.assigned_to, *[r.user for r in task.followers]]
			nt.notify(task, notify_event, [u for u in others if u not in mentioned])
	nt.broadcast(task, kind="timeline", staff_only=internal)
	return doc


@frappe.whitelist(methods=["POST"])
def add_comment(task: str, content: str = "", internal: int = 0, files: int = 0):
	"""`files`: how many files the browser is about to attach. With files the text may be empty."""
	if not access_level():
		frappe.throw(_("You do not have access to FlowTask"), frappe.PermissionError)
	internal = bool(int(internal or 0))
	if internal and not works_tasks():
		frappe.throw(_("Only developers can write internal notes"), frappe.PermissionError)
	doc_task = _task(task)
	if internal and not can_see_internal(doc_task):
		frappe.throw(_("Only developers can write internal notes"), frappe.PermissionError)
	content = (content or "").strip()
	user = frappe.session.user
	replying = (
		not internal
		and doc_task.status == "Waiting"
		and doc_task.waiting_on == "Requester"
		and user in (doc_task.requested_by, doc_task.owner)
	)
	comment = post_comment(
		doc_task, content, notify_event=None if replying else "comment", internal=internal, files_follow=cint(files) > 0
	)
	if replying:
		doc_task.reload()
		doc_task.run_action("reply")
	return comment_dict(comment, "note" if internal else "comment")


@frappe.whitelist(methods=["POST"])
def edit_comment(name: str, content: str, internal: int = 0):
	doctype = "FlowTask Internal Note" if int(internal or 0) else "FlowTask Comment"
	doc = frappe.get_doc(doctype, name)
	doc.check_permission("write")
	doc.content = (content or "").strip()
	people = mentioned_users(doc.content)
	doc.mentions = json.dumps(people) if people else None
	doc.save()
	task = frappe.get_doc("FlowTask Task", doc.task)
	nt.broadcast(task, kind="timeline", staff_only=doctype == "FlowTask Internal Note")
	return comment_dict(doc, "note" if doctype == "FlowTask Internal Note" else "comment")


def comment_dict(doc, kind: str) -> dict:
	return {
		"kind": kind,
		"name": doc.name,
		"owner": doc.owner,
		"creation": doc.creation,
		"content": doc.content,
		"edited_on": doc.edited_on,
		"files": [],
	}


TIMELINE_CAP = 1000


@frappe.whitelist()
def timeline(task: str):
	"""Comments, history and (for developers) internal notes, oldest first.

	On a very long thread the newest items are kept and `truncated` says that older ones exist."""
	doc = _task(task)
	staff = can_see_internal(doc)
	items = []
	truncated = False
	sources = [
		("comment", "FlowTask Comment", ["name", "owner", "creation", "content", "edited_on", "original_content"]),
		("activity", "FlowTask Activity", ["name", "owner", "creation", "activity_type", "from_value", "to_value", "reason", "is_internal"]),
	]
	if staff:
		sources.insert(1, ("note", "FlowTask Internal Note", ["name", "owner", "creation", "content", "edited_on", "original_content"]))
	for kind, doctype, fields in sources:
		rows = frappe.get_list(
			doctype, filters={"task": doc.name}, fields=fields, order_by="creation desc", limit=TIMELINE_CAP + 1
		)
		truncated = truncated or len(rows) > TIMELINE_CAP
		items += [{"kind": kind, **row} for row in rows[:TIMELINE_CAP]]

	by_doctype = {"FlowTask Comment": [], "FlowTask Internal Note": []}
	for item in items:
		if item["kind"] == "comment":
			by_doctype["FlowTask Comment"].append(item["name"])
		elif item["kind"] == "note":
			by_doctype["FlowTask Internal Note"].append(item["name"])
	from flowtask.api.files import files_of

	files = {}
	for doctype, names in by_doctype.items():
		files.update(files_of(doctype, names))
	for item in items:
		item["files"] = files.get(item["name"], []) if item["kind"] != "activity" else []

	items.sort(key=lambda x: (x["creation"], 0 if x["kind"] == "activity" else 1))
	from flowtask.api.tasks import user_cards

	people = {i["owner"] for i in items}
	for i in items:
		if i["kind"] == "activity" and i["activity_type"] == "Assignment":
			people.update([i.get("from_value"), i.get("to_value")])
	return {"items": items, "users": user_cards(people), "truncated": truncated}


MAX_FEED_DEPTH = 2000


@frappe.whitelist()
def activity_feed(start: int = 0, limit: int = 40, mine: int = 0, before: str | None = None):
	"""Recent history across every task the user may read, newest first.

	Comments are included (internal notes only for developers). Rows come through
	frappe.get_list, so the permission query conditions decide what is visible.
	Page with `before` (the oldest `creation` already shown); `start` still works but is
	capped, so no request can make the server read whole tables.
	"""
	if not access_level():
		frappe.throw(_("You do not have access to FlowTask"), frappe.PermissionError)
	start, limit = max(0, cint(start)), min(max(1, cint(limit) or 40), 100)
	if start >= MAX_FEED_DEPTH:
		return {"items": [], "has_more": False, "users": {}}
	window = start + limit
	user = frappe.session.user
	filters = [["owner", "=", user]] if cint(mine) else []
	if before:
		filters.append(["creation", "<", str(get_datetime(before))])
	items = []
	for row in frappe.get_list(
		"FlowTask Activity",
		filters=filters,
		fields=["name", "task", "owner", "creation", "activity_type", "from_value", "to_value", "reason"],
		order_by="creation desc",
		limit=window + 1,
	):
		items.append({"kind": "activity", **row})
	for row in frappe.get_list(
		"FlowTask Comment",
		filters=filters,
		fields=["name", "task", "owner", "creation", "content"],
		order_by="creation desc",
		limit=window + 1,
	):
		items.append({"kind": "comment", **row})
	if works_tasks():  # a worker's rows are limited to the tasks they do or gave by the query rules
		for row in frappe.get_list(
			"FlowTask Internal Note",
			filters=filters,
			fields=["name", "task", "owner", "creation", "content"],
			order_by="creation desc",
			limit=window + 1,
		):
			items.append({"kind": "note", **row})
	items.sort(key=lambda x: x["creation"], reverse=True)
	has_more = len(items) > window
	items = items[start:window]
	for item in items:
		if item.get("content") and len(item["content"]) > 280:
			item["content"] = item["content"][:280] + "…"

	task_names = list({i["task"] for i in items})
	titles = {}
	if task_names:
		for t in frappe.get_list(
			"FlowTask Task",
			filters={"name": ["in", task_names]},
			fields=["name", "title", "status"],
			limit=len(task_names),
		):
			titles[t.name] = t
	items = [dict(i, task_title=titles[i["task"]].title, task_status=titles[i["task"]].status) for i in items if i["task"] in titles]
	from flowtask.api.tasks import user_cards

	people = {i["owner"] for i in items}
	for i in items:
		if i["kind"] == "activity" and i["activity_type"] == "Assignment":
			people.update([i.get("from_value"), i.get("to_value")])
	return {"items": items, "has_more": has_more, "users": user_cards(people)}
