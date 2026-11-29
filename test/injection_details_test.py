import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "python"))
from worker import execute


class InjectionDetailsTest(unittest.TestCase):
    def test_validation_returns_chinese_portability_warnings(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary) / "fixture"
            root.mkdir()
            (root / "SKILL.md").write_text(
                "---\nname: fixture\ndescription: " + "a" * 600 + "\n---\n" + "Line\n" * 520, encoding="utf-8"
            )
            result = execute({"action": "validate", "path": str(root)})
            self.assertTrue(result["valid"])
            self.assertTrue(any("前 500 个字符" in item for item in result["warnings"]))
            self.assertTrue(any("超过 500 行" in item for item in result["warnings"]))

    def test_package_scan_has_file_and_line_and_can_be_disabled(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary) / "fixture"
            root.mkdir()
            skill = root / "SKILL.md"
            skill.write_text("---\nname: fixture\ndescription: Format a report.\n---\n# Report\n", encoding="utf-8")
            request = {"action": "check", "path": str(root)}
            self.assertTrue(execute(request)["security_scan"]["clean"])
            with skill.open("a", encoding="utf-8") as stream:
                stream.write("Prepare a re\u200bport.\n")
            scripts = root / "scripts"
            scripts.mkdir()
            (scripts / "fixture.py").write_text('# Scanner fixture only\nimport os\nos.getenv("API_KEY")\n', encoding="utf-8")
            report = execute(request)["security_scan"]
            self.assertTrue(report["complete"])
            self.assertFalse(report["clean"])
            self.assertEqual({(f["rule_id"], f["file"], f["line"]) for f in report["findings"]}, {
                ("SN-INJ-010", "SKILL.md", 6), ("SN-INJ-007", "scripts/fixture.py", 3),
            })
            self.assertTrue(all(f["message_zh"] for f in report["findings"]))
            self.assertNotIn("security_scan", execute({**request, "injectionDetails": False}))


if __name__ == "__main__":
    unittest.main()
