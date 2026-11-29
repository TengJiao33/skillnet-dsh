import sys
import unittest
import httpx
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "python"))
import diagnostics


class DiagnosticsTest(unittest.TestCase):
    def test_embedding_auth_quota_and_model_errors_never_echo_provider_details(self):
        for status, message in [(401, "认证失败，请检查 API 密钥是否正确。"),
                                (403, "访问受限，请检查密钥权限或账号状态。"),
                                (404, "接口地址或模型名称不存在，请检查后重试。"),
                                (429, "请求过于频繁或额度不足，请稍后重试。")]:
            response = httpx.Response(status, request=httpx.Request("POST", "https://fixture.invalid/embeddings"))
            error = diagnostics.APIStatusError("private provider details", response=response, body=None)
            with self.subTest(status=status), patch.object(diagnostics, "model", side_effect=error):
                self.assertEqual(diagnostics.diagnose({"checks": ["embedding"]}), {"embedding": {"ok": False, "message": message}})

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

    def test_embedding_rejects_empty_and_non_numeric_vectors(self):
        endpoint = SimpleNamespace(
            api_key=SimpleNamespace(get_secret_value=lambda: "fixture-key"),
            base_url="https://fixture.invalid/v1",
            model="fixture-embed",
        )
        for outcome, expected in [
            (ValueError("No embedding data received"), "接口未返回向量。"),
            (SimpleNamespace(data=[]), "接口未返回向量。"),
            (SimpleNamespace(data=[SimpleNamespace(embedding=[])]), "接口未返回向量。"),
            (SimpleNamespace(data=[SimpleNamespace(embedding=["not numeric"])]), "接口返回的向量格式无效。"),
            (SimpleNamespace(data=[SimpleNamespace(embedding=[True, 1.0])]), "接口返回的向量格式无效。"),
            (SimpleNamespace(data=[SimpleNamespace(embedding=[float("nan")])]), "接口返回的向量格式无效。"),
        ]:
            with self.subTest(expected=expected), patch.object(diagnostics, "model_endpoint", return_value=endpoint), \
                    patch.object(diagnostics, "OpenAI") as openai_cls:
                client = openai_cls.return_value.__enter__.return_value
                if isinstance(outcome, Exception):
                    client.embeddings.create.side_effect = outcome
                else:
                    client.embeddings.create.return_value = outcome
                self.assertEqual(diagnostics.model("embedding", object()), {"ok": False, "message": expected})


if __name__ == "__main__":
    unittest.main()
