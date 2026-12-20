"""Times the main FlowTask API calls on 10,000 tasks and 100 users, then rolls everything back.

    cd frappe-bench/sites && ../env/bin/python ../apps/flowtask/flowtask/tests/benchmark.py <site> [tasks] [users]

The rows are inserted in one transaction and never committed (a commit raises), so the site is left
as it was. Times are medians of 5 calls, in milliseconds, measured inside one Python process.
"""

import random
import statistics
import sys
import time

import frappe
from frappe.utils import add_days, add_to_date, now_datetime, nowdate

from flowtask.tests.sandbox import sandbox

DOMAIN = "bench.flowtask.invalid"
WORDS = (
	"hisob-faktura ombor qoldiq hisobot sotuv xarid buyurtma mijoz yetkazib berish kassa chegirma "
	"narx printer login parol eksport import sana format xato sekin yuklanish server zaxira tizim "
	"foydalanuvchi huquq rol jadval filtr qidiruv shablon logotip telefon"
).split()
STATUSES = ["Inbox"] * 8 + ["To Do"] * 30 + ["In Progress"] * 12 + ["Waiting"] * 5 + ["In Review"] * 5 + ["Done"] * 35 + ["Cancelled"] * 5
PRIORITIES = ["Urgent", "High", "Medium", "Low", "No Priority"]
REQUESTER_SKIPS = {"My tasks", "Inbox", "Today", "Overdue", "Calendar month", "Task detail", "Reports, this month"}
PRIORITY_RANK = {"Urgent": 1, "High": 2, "Medium": 3, "Low": 4, "No Priority": 5}


def make_users(count: int) -> dict[str, list[str]]:
	now = now_datetime()
	people = {"FlowTask Manager": [], "FlowTask Developer": [], "FlowTask Requester": []}
	users, roles = [], []
	for i in range(count):
		role = "FlowTask Manager" if i < 2 else "FlowTask Developer" if i < 10 else "FlowTask Requester"
		email = f"user{i:03d}@{DOMAIN}"
		people[role].append(email)
		users.append((email, email, f"User {i:03d}", 1, "System User", now, now, "Administrator", "Administrator"))
		roles.append((frappe.generate_hash(length=12), email, "User", "roles", role, now, now, "Administrator", "Administrator"))
	cols = ["name", "email", "first_name", "enabled", "user_type", "creation", "modified", "owner", "modified_by"]
	frappe.db.bulk_insert("User", cols, users)
	cols = ["name", "parent", "parenttype", "parentfield", "role", "creation", "modified", "owner", "modified_by"]
	frappe.db.bulk_insert("Has Role", cols, roles)
	return people


def make_tasks(count: int, people: dict[str, list[str]]) -> list[str]:
	rng = random.Random(7)
	devs = people["FlowTask Developer"] + people["FlowTask Manager"]
	reqs = people["FlowTask Requester"]
	projects = frappe.get_all("FlowTask Project", pluck="name") or [None]
	types = frappe.get_all("FlowTask Task Type", pluck="name") or [None]
	today = nowdate()
	rows, followers, names = [], [], []
	for i in range(count):
		name = f"FTB-{i:05d}"
		names.append(name)
		status = rng.choice(STATUSES)
		private = rng.random() < 0.05
		dev = rng.choice(devs)
		owner = dev if private else rng.choice(reqs + devs[:3])
		created = add_to_date(now_datetime(), days=-rng.randint(0, 180), hours=-rng.randint(0, 23))
		due = add_days(today, rng.randint(-40, 60)) if rng.random() < 0.6 else None
		priority = rng.choice(PRIORITIES)
		rows.append(
			(
				name,
				" ".join(rng.choice(WORDS) for _ in range(rng.randint(3, 8))).capitalize(),
				rng.choice(types),
				status,
				"Private" if private else "Standard",
				owner,
				None if private else owner,
				dev if (private or status != "Inbox") and rng.random() < 0.85 else None,
				due,
				due or "9999-12-31",
				priority,
				PRIORITY_RANK[priority],
				rng.choice(projects) if rng.random() < 0.7 else None,
				rng.choice(["Low", "Medium", "Medium", "High", "Urgent"]),
				None,
				add_to_date(created, days=rng.randint(0, 20)) if status == "Done" else None,
				0,
				float(i),
				created,
				created,
				"Administrator",
			)
		)
		if rng.random() < 0.1:
			followers.append((frappe.generate_hash(length=12), name, "FlowTask Task", "followers", rng.choice(reqs), created, created, owner, owner))
	cols = [
		"name", "title", "task_type", "status", "visibility", "owner", "requested_by", "assigned_to", "due_date",
		"due_sort", "priority", "priority_rank", "project", "requested_urgency", "department", "completed_on",
		"archived", "rank", "creation", "modified", "modified_by",
	]
	frappe.db.bulk_insert("FlowTask Task", cols, rows, chunk_size=2000)
	cols = ["name", "parent", "parenttype", "parentfield", "user", "creation", "modified", "owner", "modified_by"]
	frappe.db.bulk_insert("FlowTask Follower", cols, followers)
	return names


def timed(fn, runs: int = 5) -> float:
	samples = []
	for _ in range(runs):
		start = time.perf_counter()
		fn()
		samples.append((time.perf_counter() - start) * 1000)
	return statistics.median(samples)


def main(site: str, task_count: int = 10000, user_count: int = 100) -> None:
	people = {}
	with sandbox(site):
		_run(task_count, user_count, people)
	frappe.init(site=site, sites_path=".")
	frappe.connect()
	for group in people.values():
		for user in group:
			frappe.cache.hdel("roles", user)
	left = frappe.db.count("FlowTask Task", {"name": ["like", "FTB-%"]}), frappe.db.count("User", {"name": ["like", f"%@{DOMAIN}"]})
	print(f"after rollback: benchmark tasks {left[0]}, benchmark users {left[1]}")
	frappe.destroy()


def _run(task_count: int, user_count: int, people: dict) -> None:
	from flowtask.api import reports, tasks

	t0 = time.perf_counter()
	people.update(make_users(user_count))
	names = make_tasks(task_count, people)
	print(f"inserted {task_count} tasks and {user_count} users in {time.perf_counter() - t0:.1f} s (not committed)")
	total = frappe.db.count("FlowTask Task")
	print(f"FlowTask Task rows visible in this transaction: {total}")

	month_start = nowdate()[:8] + "01"
	calls = {
		"All tasks, first page (50)": lambda: tasks.list_tasks("all"),
		"All tasks, page 20": lambda: tasks.list_tasks("all", start=950),
		"My tasks": lambda: tasks.list_tasks("my"),
		"My requests (employee home)": lambda: tasks.list_tasks("requests"),
		"Inbox": lambda: tasks.list_tasks("inbox"),
		"Today": lambda: tasks.list_tasks("today"),
		"Overdue": lambda: tasks.list_tasks("overdue"),
		"Filter: High priority, open": lambda: tasks.list_tasks("all", filters={"priority": ["High"], "status": ["To Do", "In Progress"]}),
		"List search 'hisobot'": lambda: tasks.list_tasks("all", search="hisobot"),
		"Quick search 'ombor' (palette)": lambda: tasks.search("ombor"),
		"Sidebar counters": lambda: tasks.counts(),
		"Calendar month": lambda: tasks.calendar(month_start, add_days(month_start, 41)),
		"Task detail": lambda: tasks.get_task(names[123]),
		"Reports, this month": lambda: reports.summary("month"),
	}
	who = {
		"Administrator": "Administrator",
		"manager": people["FlowTask Manager"][0],
		"developer": people["FlowTask Developer"][0],
		"requester": people["FlowTask Requester"][0],
	}
	results: dict[str, dict[str, str]] = {}
	for label, user in who.items():
		frappe.set_user(user)
		frappe.local.flowtask_perm_cache = {}
		for call, fn in calls.items():
			if label == "requester" and call in REQUESTER_SKIPS:
				results.setdefault(call, {})[label] = "n/a"
				continue
			try:
				results.setdefault(call, {})[label] = f"{timed(fn):.0f}"
			except frappe.PermissionError:
				results.setdefault(call, {})[label] = "denied"
			frappe.clear_messages()
	frappe.set_user("Administrator")
	print()
	head = f"{'call':34}" + "".join(f"{w:>15}" for w in who)
	print(head)
	print("-" * len(head))
	for call, row in results.items():
		print(f"{call:34}" + "".join(f"{row.get(w, ''):>15}" for w in who))
	print("\n(ms, median of 5; n/a = not part of that role's screens)")


if __name__ == "__main__":
	main(sys.argv[1], *(int(a) for a in sys.argv[2:4]))
