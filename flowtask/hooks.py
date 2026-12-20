app_name = "flowtask"
app_title = "FlowTask"
app_publisher = "ArtGlass"
app_description = "Internal task and request tracker"
app_email = "dev@flowtask.local"
app_license = "mit"

# FlowTask's own screen at /flowtask; every sub-route serves the same page
website_route_rules = [
	{"from_route": "/flowtask/<path:app_path>", "to_route": "flowtask"},
]

add_to_apps_screen = [
	{
		"name": "flowtask",
		"logo": "/assets/flowtask/images/logo.svg",
		"title": "FlowTask",
		"route": "/flowtask",
		"has_permission": "flowtask.permissions.has_app_access",
	}
]

after_install = "flowtask.install.after_install"
after_migrate = "flowtask.install.after_migrate"
before_uninstall = "flowtask.install.before_uninstall"

has_permission = {
	"FlowTask Task": "flowtask.permissions.task_has_permission",
	"FlowTask Comment": "flowtask.permissions.comment_has_permission",
	"FlowTask Internal Note": "flowtask.permissions.internal_note_has_permission",
	"FlowTask Activity": "flowtask.permissions.activity_has_permission",
	"FlowTask Time Entry": "flowtask.permissions.time_entry_has_permission",
	"FlowTask Project": "flowtask.permissions.project_has_permission",
}

permission_query_conditions = {
	"FlowTask Task": "flowtask.permissions.task_query_conditions",
	"FlowTask Comment": "flowtask.permissions.comment_query_conditions",
	"FlowTask Internal Note": "flowtask.permissions.internal_note_query_conditions",
	"FlowTask Activity": "flowtask.permissions.activity_query_conditions",
	"FlowTask Time Entry": "flowtask.permissions.time_entry_query_conditions",
	"FlowTask Project": "flowtask.permissions.project_query_conditions",
}

scheduler_events = {
	"cron": {
		"0 8 * * *": ["flowtask.reminders.send_due_reminders"],
	},
}

# Other apps can add delivery channels (Raven, Telegram, ...):
# flowtask_notification_channels = ["myapp.flowtask.telegram_channel"]
