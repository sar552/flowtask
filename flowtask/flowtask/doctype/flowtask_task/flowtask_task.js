// Copyright (c) 2026, ArtGlass and contributors
// For license information, please see license.txt

// FlowTask keeps its own assignee, comments and history. Desk's "Assign To" and comment box
// would create data the FlowTask app never shows (audit B-33), so the form hides them and
// points to the task in the app instead.
frappe.ui.form.on("FlowTask Task", {
	refresh(frm) {
		frm.sidebar?.sidebar?.find(".form-assignments").hide();
		frm.footer?.wrapper?.find(".comment-box").hide();
		if (!frm.is_new()) {
			frm.set_intro(
				__("Work on this task in FlowTask: {0}", [
					`<a href="/flowtask/task/${encodeURIComponent(frm.doc.name)}">${frappe.utils.escape_html(frm.doc.name)}</a>`,
				]),
				"blue"
			);
		}
	},
});
