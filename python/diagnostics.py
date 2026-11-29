"""Explicit, bounded checks. Return status only, never raw network errors."""

from importlib.metadata import version
import math
from pathlib import Path
from time import monotonic
import sys

import requests
from openai import APIConnectionError, APIStatusError, APITimeoutError, OpenAI
from skillnet_ai import SkillNetClient
from skillnet_ai.core.config import model_endpoint, resolve_settings

FREE_CHECKS = ("environment", "catalog", "github")


def environment():
    return {"python": sys.executable, "pythonVersion": ".".join(map(str, sys.version_info[:3])),
            "sdkVersion": version("skillnet-ai"), "venv": Path(sys.prefix) != Path(sys.base_prefix)}


def github(settings):
    token = settings.github_token
    headers = {"Accept": "application/vnd.github+json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    response = requests.get("https://api.github.com/rate_limit", headers=headers, timeout=7, allow_redirects=False)
    response.raise_for_status()
    quota = response.json()["resources"]["core"]
    return {"remaining": int(quota["remaining"]), "limit": int(quota["limit"]),
            "resetAt": int(quota["reset"]) * 1000, "authenticated": bool(token)}


def _valid_vector(values):
    return (
        isinstance(values, list)
        and len(values) > 0
        and all(
            isinstance(item, (int, float))
            and not isinstance(item, bool)
            and math.isfinite(item)
            for item in values
        )
    )


def model(kind, settings):
    try:
        endpoint = model_endpoint(settings, "analysis" if kind == "llm" else "embedding")
    except ValueError:
        return {"ok": False, "message": "请填写完整的向量模型地址、模型名称和 API 密钥。" if kind == "embedding" else "请先保存完整的接口设置。"}
    with OpenAI(api_key=endpoint.api_key.get_secret_value(), base_url=endpoint.base_url,
                timeout=9, max_retries=0) as client:
        if kind == "embedding":
            try:
                data = client.embeddings.create(model=endpoint.model, input="ping")
            except ValueError:
                return {"ok": False, "message": "接口未返回向量。"}
            vector = data.data[0].embedding if getattr(data, "data", None) else None
            if not vector:
                return {"ok": False, "message": "接口未返回向量。"}
            if not _valid_vector(vector):
                return {"ok": False, "message": "接口返回的向量格式无效。"}
            return {"dimensions": len(vector)}
        data = client.chat.completions.create(model=endpoint.model, messages=[{"role": "user", "content": "Reply OK."}],
                                              max_tokens=8)
        if not data.choices or data.choices[0].message.content is None:
            return {"ok": False, "message": "接口未返回文本。"}
        return {}


def diagnose(request):
    checks = request.get("checks", FREE_CHECKS)
    settings = resolve_settings(**request["_settings"]) if request.get("useDraft") else resolve_settings()
    results = {}
    for check in checks:
        started = monotonic()
        try:
            if check == "environment":
                data = environment()
            elif check == "catalog":
                SkillNetClient().search("pdf", mode="keyword", limit=1)
                data = {}
            elif check == "github":
                data = github(settings)
            elif check in {"embedding", "llm"}:
                data = model(check, settings)
            else:
                continue
            results[check] = {"ok": True, **data, "ms": round((monotonic() - started) * 1000)}
        except (requests.Timeout, APITimeoutError):
            results[check] = {"ok": False, "message": "连接超时。"}
        except (requests.HTTPError, APIStatusError) as error:
            status = getattr(error.response, "status_code", None)
            message = {
                401: "认证失败，请检查 API 密钥是否正确。",
                403: "访问受限，请检查密钥权限或账号状态。",
                404: "接口地址或模型名称不存在，请检查后重试。",
                429: "请求过于频繁或额度不足，请稍后重试。",
            }.get(status, "服务返回错误。")
            results[check] = {"ok": False, "message": message}
        except (requests.RequestException, APIConnectionError):
            results[check] = {"ok": False, "message": "无法连接，请检查地址和网络。"}
        except Exception:
            results[check] = {"ok": False, "message": "检查未完成，请检查设置后重试。"}
    return results
