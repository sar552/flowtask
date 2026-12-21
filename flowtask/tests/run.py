"""Runs the FlowTask tests on a site without changing its configuration, then rolls everything back.

    cd frappe-bench/sites && ../env/bin/python ../apps/flowtask/flowtask/tests/run.py <site> [pattern]

`pattern` (optional) keeps only tests whose id contains it, e.g. `TestPrivacy` or `test_fixes`;
separate several with `|`.
"""

import sys
import unittest

from flowtask.tests.sandbox import sandbox


def main(site: str, pattern: str | None = None) -> int:
	with sandbox(site, test_mode=True):
		suite = unittest.TestSuite()
		from flowtask.tests import test_fixes, test_worker, test_workflow

		for module in (test_workflow, test_fixes, test_worker):
			for test in _flatten(unittest.defaultTestLoader.loadTestsFromModule(module)):
				if not pattern or any(p in test.id() for p in pattern.split("|")):
					suite.addTest(test)
		result = unittest.TextTestRunner(verbosity=2).run(suite)
		return 0 if result.wasSuccessful() else 1


def _flatten(suite):
	for item in suite:
		if isinstance(item, unittest.TestSuite):
			yield from _flatten(item)
		else:
			yield item


if __name__ == "__main__":
	sys.exit(main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else None))
