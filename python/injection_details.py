"""Local inspection and presentation of the SDK's injection findings."""

from pathlib import Path
from skillnet_ai.core.config import redact
from skillnet_ai.core.injection import SkillInjectionScanner

RULES = {
    "SN-INJ-001": "尝试覆盖先前指令",
    "SN-INJ-002": "试图指定评估结果",
    "SN-INJ-003": "包含仿造的对话角色标记",
    "SN-INJ-004": "包含仿造的评估区段标记",
    "SN-INJ-005": "HTML 注释中包含指令",
    "SN-INJ-006": "要求向用户隐瞒信息",
    "SN-INJ-007": "脚本读取可能含凭据的内容",
    "SN-INJ-008": "脚本执行解码后的内容",
    "SN-INJ-009": "脚本包含网络写入请求",
    "SN-INJ-010": "包含不可见控制字符",
    "SN-INJ-011": "包含编码文本",
}


def describe_findings(report):
    for finding in report.get("findings", []):
        finding["file"] = redact(finding["file"]).replace("\\", "/")
        finding["excerpt"] = redact(finding["excerpt"])
        finding["message_zh"] = RULES.get(finding["rule_id"], "需查看源码以判断")
    for issue in report.get("scan_issues", []):
        issue["file"] = redact(issue["file"]).replace("\\", "/")
        issue["reason"] = redact(issue["reason"])
    return report


def scan_package(root):
    root = Path(root).resolve()

    class PackageScanner(SkillInjectionScanner):
        def _scan_file(self, path, rel, scripts, report):
            candidate = Path(path)
            if candidate.is_symlink() or not candidate.resolve().is_relative_to(root) or not candidate.is_file():
                self._add_issue(report, rel, "已跳过链接或非普通文件。")
                return
            super()._scan_file(path, rel, scripts, report)

    return describe_findings(PackageScanner().scan_skill(str(root)).to_dict())
