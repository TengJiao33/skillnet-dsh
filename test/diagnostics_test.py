import sys
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "python"))
import diagnostics


class DiagnosticsTest(unittest.TestCase):
    def test_free_defaults_never_touch_models(self):
        with patch.object(diagnostics, "github", return_value={"authenticated": False, "remaining": 42, "limit": 60}), \
                patch.object(diagnostics, "SkillNetClient") as client, patch.object(diagnostics, "model") as model:
            result = diagnostics.diagnose({})
            self.assertEqual(set(result), {"environment", "catalog", "github"})
            self.assertTrue(result["environment"]["ok"])
            self.assertEqual(result["github"]["remaining"], 42)
            client.return_value.search.assert_called_once_with("pdf", mode="keyword", limit=1)
            model.assert_not_called()

    def test_quota_only_returns_status_and_model_timeout_drops_exception_text(self):
        with patch.object(diagnostics.requests, "get") as get:
            get.return_value.json.return_value = {"resources": {"core": {"remaining": 9, "limit": 10, "reset": 100}}}
            self.assertEqual(diagnostics.github(SimpleNamespace(github_token="test-placeholder")),
                             {"remaining": 9, "limit": 10, "resetAt": 100000, "authenticated": True})
        with patch.object(diagnostics, "model", side_effect=diagnostics.requests.Timeout("fixture detail")) as model:
            self.assertEqual(diagnostics.diagnose({"checks": ["embedding"]}), {"embedding": {"ok": False, "message": "连接超时。"}})
            self.assertEqual(model.call_args.args[0], "embedding")


if __name__ == "__main__":
    unittest.main()
