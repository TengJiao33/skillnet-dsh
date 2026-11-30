<div align="center">

# SkillNet for DeepSeek Harness

**简体中文** · [English](README.en.md)

[![Version](https://img.shields.io/badge/version-0.7.0-078b6b.svg)](package.json)
[![DSH](https://img.shields.io/badge/DSH-0.2.2--rc.5-223744.svg)](https://github.com/deepseek-ai/deepseek-harness)
[![SkillNet SDK](https://img.shields.io/badge/skillnet--ai-0.1.5-1a9b8e.svg)](https://github.com/zjunlp/SkillNet)
[![License: MIT](https://img.shields.io/badge/license-MIT-4e7388.svg)](LICENSE)

面向 [DeepSeek Harness (DSH)](https://github.com/deepseek-ai/deepseek-harness) 的 [SkillNet](https://github.com/zjunlp/SkillNet) 原生插件，用于在同一工作区内发现、管理、分析、创建和调用可复用技能。

[功能一览](#功能一览) · [快速安装](#快速安装) · [使用指南](#使用指南) · [模型与本地数据](#模型与本地数据) · [常见问题](#常见问题) · [开发与测试](#开发与测试)

</div>

![我的技能库与关系网图](docs/screenshots/v07/library-light.png)

> 文中截图均在隔离的 DSH 0.2.2-rc.5 桌面端环境中以 2× 分辨率采集，模型推理与目录接口使用可复现的测试夹具。

---

## 功能一览

插件通过 DSH 原生槽位运行，跟随宿主语言（简体中文 / English）与浅色 / 深色主题，默认复用当前或选定的 DSH 模型，无需单独部署 Web 服务或填写第二套分析密钥。

| 模块 | 核心能力 |
| --- | --- |
| **我的技能库** | 三栏浏览技能列表、关系网图与详情源码；支持多技能库切换、源码行号证据定位、后台建图与历史记录查看 |
| **使用情况看板** | 统计当前库近 30 天调用次数、活跃率、图谱覆盖率、评估覆盖率以及调用排行与未使用清单 |
| **发现与安装管理** | 搜索与浏览 SkillNet 公开目录，常驻检索与分类筛选；安装前阅读完整技能包、查看行级更新差异、支持卸载恢复 |
| **对话集成与跨库调用** | 对话输入框快捷选技，支持分库切换和全局检索。对话路由可直接加载独立库的技能或组合多个库，结果以结构化卡片呈现。 |
| **建图与任务匹配** | 建图用向量模型筛选候选关系，再用大模型判断。任务匹配可在未建图时使用 DSH 模型。 |
| **创建与质量评估** | 支持从需求描述、DSH 对话、任务记录、文档（Markdown / TXT / DOCX / PPTX / PDF）或 GitHub 仓库生成并编辑草稿，支持安装前五维质量评估 |
| **环境与连接诊断** | 首次打开自动引导准备隔离 Python 虚拟环境；设置页提供目录服务、GitHub 配额与独立接口连通性检查 |

---

## 快速安装

- **运行环境**：已验收宿主为 DSH **0.2.2-rc.5**，后端固定 **skillnet-ai==0.1.5**，需本机具备 **Python 3.10+**（或 `uv`）；从源码构建需 **Node.js 22.19+**。

1. 打开 DSH 的 **插件 → 添加插件**。
   - 安装 npm 发布包：填写 `dsh-skillnet`。
   - 安装本地构建目录：填写插件根目录的绝对路径。
2. 点击 **立即启用**，在左侧栏打开 **SkillNet**。
3. 若首次使用出现 **准备 Python 环境** 向导，选择下载源（PyPI 官方源或镜像）并点击 **安装依赖**。安装完成后会自动核对 SDK 版本并进入技能库。

<details>
<summary>从源码构建或使用 .tgz 本地包安装</summary>

在仓库根目录执行：

```sh
npm ci
npm run build
npm pack
```

- 直接添加构建后的仓库根目录至 DSH，或将生成的 `.tgz` 解压后添加包含 `package.json` 的 `package` 目录，均可在插件内通过向导完成 Python 环境配置。
- 如果本机已有安装好 `skillnet-ai[ui,graph,dsh]==0.1.5` 的 Python 环境，可在启动 DSH 前通过环境变量 `DSH_SKILLNET_PYTHON` 指定该解释器路径。

</details>

---

## 使用指南

### 1. 我的技能库与关系图谱

首次打开会自动连接 DSH 个人技能目录（按显式 `dshHome` → `DSH_HOME` → `~/.dsh/skills` 解析）。通过顶栏 **管理 → 新建技能库** 可创建多个独立的分类技能库（保存在 `DSH_HOME/skillnet/libraries/<库名>/skills`，支持中文库名），或连接已有本地技能目录。

- **关系视图**：支持「网图 / 列表」切换与「一跳 / 两跳」展开，悬停或选中连线可在底部查看关系摘要，点击进入右侧「关系详情」并定位来源 / 目标技能的源码证据行。
- **增量建图**：点击 **更新图谱** 会核对源码与配置变化，无变动时直接提示「图谱已是最新」；有变动时启动可取消的后台作业，复用已校验缓存，中途停止不破坏旧图谱。

![关系详情与证据行号定位](docs/screenshots/v07/relation-light.png)

### 2. 使用情况看板

点击技能库顶栏的 **使用情况**，可直观查看当前库的近 30 天调用总量、技能活跃率、图谱覆盖率、评估覆盖率，以及按频次排列的调用分布与尚未使用技能，点击任意条目可直接定位到对应技能详情。

![使用情况监控看板](docs/screenshots/v07/usage-light.png)

### 3. 发现、预览与更新管理

在 **发现** 页可直接浏览热门技能或按关键词 / 语义 / 分类 / 星标筛选检索：

- 点击 **查看** 打开统一阅读弹窗，在「说明 / 源码 / 文件」间切换检查完整技能包内容；
- 点击 **下载** 校验结构后选择目标技能库确认安装，下载保留目录指定的版本提交；
- 由插件管理的技能支持在详情中 **检查更新**，以行级差异预览 `SKILL.md` 变更后备份更新；卸载后的技能可在 **管理 → 已移除技能** 恢复。

![发现页与常驻筛选栏](docs/screenshots/v07/discover-light.png)

### 4. 对话内路由与输入框快捷选技

- **添加到对话**：在输入框快捷选技、技能详情、任务匹配或图谱组合中选好技能后，SkillNet 优先使用对话中与所选来源及版本匹配的原生技能。需要跨库时，草稿会引用所选库内的 `SKILL.md` 和资源目录，无需复制到个人库。
- **自然语言路由**：在对话中可指定单个独立库、自动选库，或让多个库一起匹配。路由工具可以直接加载所选库内的技能指令并返回资源目录。卡片显示推荐、已加载或受阻状态，技能自身的调用权限仍然生效。

### 5. 创建技能与质量评估

**创建** 页支持从 **描述需求**、**DSH 对话**、**任务记录**、**文档**（Markdown / TXT / Word / PPT / PDF）和 **GitHub 仓库** 五类来源生成技能草稿。生成完成后可在弹窗内直接编辑 `SKILL.md`、执行五维质量评估（安全性、完整性、可执行性、成本意识、可维护性），确认后再安装到指定技能库。

![创建技能页面](docs/screenshots/v07/create-light.png)

### 更多界面预览

<details>
<summary>查看深色主题、技能包阅读、行级更新差异、对话路由与设置页</summary>

![深色主题下的技能库与关系图](docs/screenshots/v07/library-dark.png)

![深色主题下的使用情况看板](docs/screenshots/v07/usage-dark.png)

![技能包说明与文件浏览](docs/screenshots/v07/package-light.png)

![行级技能更新差异](docs/screenshots/v07/diff-dark.png)

![对话内路由结果卡片](docs/screenshots/v07/route-dark.png)

![设置页与网络配额检查](docs/screenshots/v07/settings-light.png)

</details>

---

## 模型与本地数据

- **模型复用**：默认使用 DSH 当前或选定模型；路由、创建、评估与查询改写均在 DSH 受限推理任务中运行，仅继承模型配置，不继承原对话上下文或工具权限。
- **建图**：第一次点击 **建图** 或 **更新图谱** 时，如果还没有向量模型配置，面板会打开配置弹窗。可选硅基流动 `BAAI/bge-m3`、OpenAI、Ollama 本地或其他 OpenAI 兼容接口。验证通过后保存并继续建图。硅基流动的免费额度以模型页为准。[硅基流动模型页](https://www.siliconflow.cn/models/BAAI%2Fbge-m3)
- **日常操作**：浏览旧图谱、发现、安装、创建、单技能评估和任务匹配可以不配置向量模型。有匹配的向量索引时，任务匹配会优先使用它。
- **高级配置**：可在 **设置** 中直接保存向量模型，也可配置独立模型接口、独立路由接口、GitHub Token、下载镜像与目录服务。
- **凭据安全**：所有密钥仅保存于 DSH 凭据服务，前端不回显，仓库内不包含任何预置凭据。

| 数据项 | 默认保存路径 |
| --- | --- |
| DSH 个人技能 | `DSH_HOME/skills/` |
| 独立技能库 | `DSH_HOME/skillnet/libraries/<库名>/skills/` |
| 库连接与非敏感设置 | `DSH_HOME/skillnet/workspace.json`、`settings.json` |
| 建图 / 创建 / 评估任务与结果 | `DSH_HOME/skillnet/tasks/`、`results/`、`artifacts/` |
| 预览暂存与安装记录 | `DSH_HOME/skillnet/staging/`、`installations/` |
| 分析快照与缓存 | 对应技能目录下的 `.skillnet/` |
| 使用频次记录 | `DSH_HOME/skillnet/usage.jsonl` |

断开目录连接或卸载插件不会删除已有技能文件与分析记录。

---

## 常见问题

- **安装后侧边栏没有 SkillNet 入口**：确认在插件页已点击 **立即启用**，并刷新界面或重启 DSH 桌面端。
- **提示缺少 Python 环境或 `skillnet-ai`**：检查插件目录包含 `package.json`、`requirements.txt`、`src/`、`python/`，通过 **准备 Python 环境** 安装依赖，或设置 `DSH_SKILLNET_PYTHON` 指向已有环境。
- **发现页检索超时或下载失败**：发现与下载分别依赖 SkillNet 托管目录服务与 GitHub。目录瞬时超时（如 504）会自动降级重试，也可点击 **重试**、切换「关键词」检索，或在 **设置** 中配置 GitHub Token / 下载镜像。
- **“我的技能库”为空或没有关系图**：本地目录为空时可先从 **发现** 安装或到 **创建** 生成技能；关系图需点击 **建图 / 更新图谱** 生成，普通使用与默认路由不依赖图谱。

---

## 开发与测试

项目结构分为三层：`client/` 为共享宿主 React 的前端源码（由 `npm run build` 打包至 `src/panel.js`），`src/` 为 DSH 插件服务与工具注册层，`python/` 为固定版本的 `skillnet-ai` 适配层。

准备 Python 依赖后执行全套检查与测试：

```powershell
npm ci
npm run typecheck
npm run build
npm run check
npm test
```

在已安装桌面端 DSH 的 Windows 环境中，运行 `npm run capture:showcase` 可在隔离 profile 下重拍全套 2× 展示截图。

可通过 `DSH_HOME/skillnet/settings.json` 中的 `"features"` 字段（如 `{"m8": false}`）或环境变量 `DSH_SKILLNET_DISABLE_FEATURES=m8,m11` 按模块关闭对应扩展特性。

---

## 致谢与许可

- 上游项目：[zjunlp/SkillNet](https://github.com/zjunlp/SkillNet)，工作台前端来源版本记录于 [`client/upstream/UPSTREAM.json`](client/upstream/UPSTREAM.json)。
- 许可协议见 [`LICENSE`](LICENSE) 与 [`NOTICE`](NOTICE)。
