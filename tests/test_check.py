"""Regression tests for the repository checker."""

import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SKILL = Path(".agents/skills/hackathon-deliver/SKILL.md")


class CheckTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        files = [
            ROOT / "scripts/check.py",
            ROOT / "README.md",
            ROOT / "AGENTS.md",
            *ROOT.glob("docs/*.md"),
            ROOT / "docs/map.html",
            ROOT / "examples/wfm/dec15.json",
            ROOT / "tests/test_wfm_reference.py",
            ROOT / ".github/pull_request_template.md",
            *ROOT.glob(".agents/skills/*/SKILL.md"),
        ]
        for source in files:
            target = self.root / source.relative_to(ROOT)
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source, target)

    def run_check(self):
        return subprocess.run(
            [sys.executable, "scripts/check.py"],
            cwd=self.root,
            capture_output=True,
            encoding="utf-8",
        )

    def assert_failure(self, diagnostic):
        result = self.run_check()
        self.assertEqual(result.returncode, 1, result.stderr)
        self.assertIn(diagnostic, result.stderr)

    def test_clean_project(self):
        result = self.run_check()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertTrue(result.stdout.startswith("OK"), result.stdout)
        self.assertEqual(result.stderr, "")

    def test_broken_link(self):
        with (self.root / "README.md").open("a", encoding="utf-8") as readme:
            readme.write("\n[Broken](missing.md)\n")
        self.assert_failure("README.md — проверь ссылку missing.md")

    def test_missing_description(self):
        path = self.root / SKILL
        content = path.read_text(encoding="utf-8")
        content = re.sub(r"^description:.*\n", "", content, count=1, flags=re.MULTILINE)
        path.write_text(content, encoding="utf-8")
        self.assert_failure("hackathon-deliver — проверь поле description")

    def test_mismatched_name(self):
        path = self.root / SKILL
        content = path.read_text(encoding="utf-8")
        content = re.sub(r"^name:.*$", "name: wrong", content, count=1, flags=re.MULTILINE)
        path.write_text(content, encoding="utf-8")
        self.assert_failure("hackathon-deliver — name должен совпадать с именем папки")

    def test_broken_knowledge_link(self):
        with (self.root / "docs/knowledge.md").open("a", encoding="utf-8") as knowledge:
            knowledge.write("\n[Broken](missing.md)\n")
        self.assert_failure("docs/knowledge.md — проверь ссылку missing.md")

    def test_missing_required_skill(self):
        (self.root / SKILL).unlink()
        self.assert_failure(f"{SKILL} — файл отсутствует")
