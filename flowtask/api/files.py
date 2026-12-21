"""Attachments: FlowTask's own upload endpoint.

Frappe's `upload_file` lets a user without Desk access upload only a short list of types
(no WEBP, HEIC or ZIP), and an employee with only the FlowTask Requester role has no Desk.
This endpoint checks access to the task or comment itself, applies FlowTask's allow-list and
then the site's own rules: allowed extensions, the size limit and the unsafe-PDF check, which
the File doctype runs on insert. Files are always private; who may read one follows the task.
"""

import os

import frappe
from frappe import _
from frappe.core.api.file import get_max_file_size

from flowtask.permissions import has_app_access

# voice messages: recorded in the browser (webm; m4a on iPhone), from a phone or Telegram (ogg)
AUDIO_EXTENSIONS = ("webm", "ogg", "oga", "opus", "m4a", "mp3", "wav", "aac")
# documents, screenshots, phone photos, spreadsheets, archives and voice; nothing a browser would run
ALLOWED_EXTENSIONS = (
	"png", "jpg", "jpeg", "webp", "gif", "heic", "heif",
	"pdf", "txt", "csv", "log", "json",
	"xlsx", "xls", "docx", "doc", "pptx", "ppt", "odt", "ods",
	"zip",
	*AUDIO_EXTENSIONS,
)  # fmt: skip
IMAGE_EXTENSIONS = ("png", "jpg", "jpeg", "webp", "gif")
TARGETS = ("FlowTask Task", "FlowTask Comment", "FlowTask Internal Note")


def extension(filename: str) -> str:
	return os.path.splitext(filename or "")[1].lstrip(".").lower()


def _site_extensions() -> set[str]:
	"""The site's own allow-list (System Settings), empty when the site allows every type."""
	text = frappe.get_system_settings("allowed_file_extensions") or ""
	return {e.strip().lstrip(".").lower() for e in text.splitlines() if e.strip()}


def allowed_extensions() -> list[str]:
	site = _site_extensions()
	return [e for e in ALLOWED_EXTENSIONS if not site or e in site]


def limits() -> dict:
	"""What the browser checks before it sends a file; the server checks the same again."""
	return {"max_size": get_max_file_size(), "extensions": allowed_extensions()}


def check_type(filename: str):
	ext = extension(filename)
	if ext not in ALLOWED_EXTENSIONS:
		label = _("{0} files").format(ext.upper()) if ext else _("Files without an extension")
		frappe.throw(
			_("{0} cannot be attached. Allowed: {1}").format(label, ", ".join(e.upper() for e in allowed_extensions())),
			title=_("File type not allowed"),
		)
	site = _site_extensions()
	if site and ext not in site:
		frappe.throw(_("This site does not accept {0} files").format(ext.upper()), title=_("File type not allowed"))


def _target(doctype: str, name: str):
	"""The document the file goes on, if the session user may attach to it."""
	if doctype not in TARGETS or not name:
		frappe.throw(_("Not found"), frappe.DoesNotExistError)
	if doctype == "FlowTask Task":
		from flowtask.api.tasks import _load

		return _load(name, "write")
	if not frappe.db.exists(doctype, name):
		frappe.throw(_("Not found"), frappe.DoesNotExistError)
	doc = frappe.get_doc(doctype, name)
	task = frappe.get_doc("FlowTask Task", doc.task)
	if not task.has_permission("read"):
		frappe.throw(_("Not found"), frappe.DoesNotExistError)
	if doc.owner != frappe.session.user and frappe.session.user != "Administrator":
		frappe.throw(_("Only the author can attach files to a comment"), frappe.PermissionError)
	return doc


def serialize_file(file, can_delete: bool | None = None) -> dict:
	from flowtask.files import may_delete

	return {
		"name": file.name,
		"file_name": file.file_name,
		"file_url": file.file_url,
		"file_size": file.file_size,
		"is_private": file.is_private,
		"owner": file.owner,
		"creation": file.creation,
		"is_image": extension(file.file_name) in IMAGE_EXTENSIONS,
		"can_delete": may_delete(file) if can_delete is None else can_delete,
	}


FILE_FIELDS = ("name", "file_name", "file_url", "file_size", "is_private", "owner", "creation", "attached_to_doctype", "attached_to_name")


def files_of(doctype: str, names: list[str]) -> dict[str, list[dict]]:
	"""Files attached to these documents, oldest first, keyed by document name."""
	out: dict[str, list[dict]] = {}
	if not names:
		return out
	rows = frappe.get_all(
		"File",
		filters={"attached_to_doctype": doctype, "attached_to_name": ("in", names)},
		fields=list(FILE_FIELDS),
		order_by="creation asc",
	)
	for row in rows:
		out.setdefault(row.attached_to_name, []).append(serialize_file(row))
	return out


def attach(doctype: str, name: str, filename: str, content: bytes) -> dict:
	"""Saves one file on a task, comment or internal note and returns it."""
	if not has_app_access():
		frappe.throw(_("You do not have access to FlowTask"), frappe.PermissionError)
	filename = os.path.basename((filename or "").replace("\\", "/")).strip()[:140]
	if not filename:
		frappe.throw(_("The file has no name"))
	_target(doctype, name)
	check_type(filename)
	if not content:
		frappe.throw(_("The file {0} is empty").format(filename))
	limit = get_max_file_size()
	if len(content) > limit:
		frappe.throw(
			_("{0} is larger than {1} MB").format(filename, round(limit / 1048576)), title=_("File too large")
		)
	file = frappe.get_doc(
		{
			"doctype": "File",
			"file_name": filename,
			"attached_to_doctype": doctype,
			"attached_to_name": name,
			"is_private": 1,
			"content": content,
		}
	)
	try:
		file.insert()
	except (frappe.ValidationError, frappe.PermissionError):
		raise
	except Exception:
		# e.g. a damaged PDF breaks the unsafe-content check: log it, tell the user plainly
		frappe.log_error(title="FlowTask attachment could not be saved")
		frappe.throw(
			_("{0} could not be read. It may be damaged; try another file.").format(filename),
			title=_("File not saved"),
		)
	return serialize_file(file)


@frappe.whitelist(methods=["POST"])
def upload():
	"""multipart/form-data: file, doctype, docname."""
	files = frappe.request.files if frappe.request else {}
	file = files.get("file") if files else None
	if not file:
		frappe.throw(_("Choose a file to attach"))
	return attach(frappe.form_dict.get("doctype"), frappe.form_dict.get("docname"), file.filename, file.stream.read())
