<a id="top"></a>

<div align="center">

<p>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/skillnet-logo-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/skillnet-logo-light.png">
    <img src="docs/assets/skillnet-logo-light.png" alt="SkillNet" width="280">
  </picture>
</p>

<h1>SkillNet for DeepSeek Harness</h1>

<p>
  <strong>把可复用技能完整接入 DeepSeek Harness：发现、构图、自动路由、跨库直载与多源创建，尽在原生工作台。</strong>
</p>

<p>
  <a href="package.json"><img src="https://img.shields.io/badge/version-0.7.0-078b6b.svg" alt="Version 0.7.0"></a>
  <a href="https://github.com/deepseek-ai/deepseek-harness"><img src="https://img.shields.io/badge/DSH-0.2.2--rc.5-1d7660.svg" alt="DeepSeek Harness 0.2.2-rc.5"></a>
  <a href="https://github.com/zjunlp/SkillNet"><img src="https://img.shields.io/badge/skillnet--ai-0.1.5-223744.svg" alt="skillnet-ai 0.1.5"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-4e7388.svg" alt="MIT License"></a>
</p>

<p>
  <strong>简体中文</strong> &nbsp;|&nbsp; <a href="#english">English ↓</a>
</p>

<p>
  <a href="#核心亮点">核心亮点</a> &nbsp;|&nbsp;
  <a href="#快速上手">快速上手</a> &nbsp;|&nbsp;
  <a href="#功能全景">功能全景</a> &nbsp;|&nbsp;
  <a href="#模型与数据安全">模型与数据安全</a> &nbsp;|&nbsp;
  <a href="#常见问题">常见问题</a> &nbsp;|&nbsp;
  <a href="#开发与测试">开发与测试</a>
</p>

<br>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/v07/library-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/screenshots/v07/library-light.png">
  <img src="docs/screenshots/v07/library-light.png" alt="SkillNet 我的技能库与可视化关系图谱" width="100%">
</picture>

</div>

---

## 核心亮点

当你的 Agent 技能从几个增长到几十、上百个，管理、检索、复用和组合就会迅速成为瓶颈。**SkillNet for DeepSeek Harness** 作为 [DeepSeek Harness (DSH)](https://github.com/deepseek-ai/deepseek-harness) 的原生插件，将 [SkillNet](https://github.com/zjunlp/SkillNet) 的完整技能生命周期无缝嵌入桌面端，无需单独启动 Web 服务，也无需配置第二套主模型密钥。

- **对话内自动路由与跨库直载**：顶栏一键开关 **路由**，对话中按任务自动匹配并加载最合适的技能；也可以通过输入框快捷选技跨库直连，无需把独立库技能复制到个人目录。
- **可视化技能图谱与断点续建**：向量初筛 + 大模型复核构建「可组合 / 相似」关系网络，支持源码行号证据直达；大规模建图内置 AIMD 动态并发调速、4 阶段实时监控与取消后断点续建，零重复消耗。
- **公开目录极速发现与行级更新**：内置 5 分钟热缓存与 504 自动降级重试，安装前支持完整技能包阅读与安全扫描，后续更新提供逐行 Diff 预览、自动备份与卸载恢复。
- **五源一键创建与五维质量评估**：从需求描述、DSH 对话、任务记录、办公文档（Markdown / TXT / DOCX / PPTX / PDF）或 GitHub 仓库生成 `SKILL.md` 草稿，支持在线编辑与单技能 / 批量五维评估。
- **原生融入与隐私透明**：深度适配 DSH 浅色与同源深青翠暗色主题、中英双语切换，默认直接复用当前 DSH 模型，所有 API 密钥仅保存在 DSH 凭据服务中。

---

## 快速上手

### 环境要求

- **DeepSeek Harness**：已验收版本 `0.2.2-rc.5`（兼容范围 `>=0.2.2-rc.1 <0.3.0`）
- **Python**：本机安装 `Python 3.10+`（或 `uv`），插件内固定隔离安装 `skillnet-ai==0.1.5`
- **Node.js**：仅从源码构建时需要 `22.19+`

### 3 步完成安装

1. 打开 DSH 的 **插件 → 添加插件**：
   - 安装 npm 发布包：直接填写 `dsh-skillnet`。
   - 安装本地目录：填写插件根目录的绝对路径。
2. 点击 **立即启用**，在左侧导航栏点击 **SkillNet**。
3. 首次进入时会自动打开 **初始化 SkillNet** 向导：选择 **PyPI 官方源** 或 **清华镜像（推荐）**，点击 **开始安装** 即可在插件目录内独立配置好运行组件（通常约 1 分钟，不影响本机其他环境）。

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/v07/setup-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="docs/screenshots/v07/setup-light.png">
    <img src="docs/screenshots/v07/setup-light.png" alt="首次使用初始化向导" width="460">
  </picture>
</div>

<details>
<summary>从源码构建、使用 .tgz 离线包或复用已有 Python 环境</summary>

在仓库根目录执行构建与打包：

```sh
npm ci
npm run build
npm pack
```

- 可直接将构建后的仓库根目录添加到 DSH，或将生成的 `.tgz` 解压后添加包含 `package.json` 的 `package` 目录。
- 若本机已准备好包含 `skillnet-ai[ui,graph,dsh]==0.1.5` 的 Python 环境，可在启动 DSH 前设置环境变量 `DSH_SKILLNET_PYTHON` 指向该解释器路径，重启后即可跳过向导。

</details>

---

## 功能全景

### 1. 我的技能库、关系图谱与实时建图监控

首次打开自动连接 DSH 个人技能目录（展示为 **我的技能库**）。通过 **管理 → 新建技能库** 可按业务领域建立多个独立技能库（支持中文库名），或直接关联任意已有本地文件夹。

- **三栏工作台**：左栏检索技能并支持一键 **批量评估**，中栏以「一跳 / 两跳」网图或列表展示「可组合 / 相似」关系，右栏查看技能画像、评估与完整源码，点击行号标签（如 `L5`、`L7`）直接定位到原始 `SKILL.md` 证据行。
- **高并发建图与断点续建**：建图采用动态并发控制（AIMD）自动适应接口响应与限流退避；顶部常驻紧凑进度条，点击可展开 **4 阶段实时监控浮窗**。进度实时落盘，随时可取消，下次在 **建图记录** 时间线中点击 **从已保存进度继续** 即可完整复用已算缓存。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/v07/relation-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/screenshots/v07/relation-light.png">
  <img src="docs/screenshots/v07/relation-light.png" alt="关系详情与源码行号证据定位" width="100%">
</picture>

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/v07/build-monitor-dark.png">
        <source media="(prefers-color-scheme: light)" srcset="docs/screenshots/v07/build-monitor-light.png">
        <img src="docs/screenshots/v07/build-monitor-light.png" alt="4 阶段实时建图监控浮窗">
      </picture>
      <br><sub><b>4 阶段实时建图监控</b>：展示理解技能 / 分析关联 / 复核关系 / 发布图谱与实时并发速度</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/v07/build-history-dark.png">
        <source media="(prefers-color-scheme: light)" srcset="docs/screenshots/v07/build-history-light.png">
        <img src="docs/screenshots/v07/build-history-light.png" alt="建图历史时间线与断点续建">
      </picture>
      <br><sub><b>建图记录时间线</b>：原地展开每次建图详情与耗时，取消或失败后一键续建</sub>
    </td>
  </tr>
</table>

### 2. 对话内自动路由与跨库直载

- **顶栏「路由」开关**：默认开启，开启后在 DSH 对话中提出任务会自动匹配并加载最合适的技能，也可指定单个独立库或组合多个库协同工作；关闭后即时卸载路由工具与系统提示词并持久化保存，不影响技能库管理、建图与手动选用。
- **结构化路由卡片与快捷选技**：对话内清晰呈现已加载 / 推荐 / 受阻技能与资源目录；也可随时点击聊天输入框的快捷选技按钮，按库搜索并直接把技能插入草稿，无需复制到个人库。

<table>
  <tr>
    <td width="58%" align="center" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/v07/route-dark.png">
        <source media="(prefers-color-scheme: light)" srcset="docs/screenshots/v07/route-light.png">
        <img src="docs/screenshots/v07/route-light.png" alt="对话内自动路由结果卡片">
      </picture>
      <br><sub><b>对话内路由卡片</b>：直接展示跨库加载的技能指令、摘要与状态</sub>
    </td>
    <td width="42%" align="center" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/v07/quick-picker-dark.png">
        <source media="(prefers-color-scheme: light)" srcset="docs/screenshots/v07/quick-picker-light.png">
        <img src="docs/screenshots/v07/quick-picker-light.png" alt="输入框快捷选技面板">
      </picture>
      <br><sub><b>输入框快捷选技</b>：随时跨库检索并一键插入对话草稿</sub>
    </td>
  </tr>
</table>

### 3. 发现公开技能、包阅读与行级更新

在 **发现** 页探索 SkillNet 托管目录中的公开技能，默认仅展示最常用的 **分类**、**排序** 与 **更多筛选** 渐进式展开条，并内置 5 分钟列表缓存、一键 **刷新** 与 504 超时自动降量重试。

- **安装前完整阅览**：点击 **查看** 在统一弹窗内切换阅读「说明 / 源码 / 文件」以及目录已有评估；点击 **下载** 校验结构后任选目标技能库安装。
- **安全更新与回滚**：对插件安装的技能支持 **检查更新**，逐行 Diff 预览 `SKILL.md` 变更并备份覆盖；卸载的技能可在 **管理 → 已移除技能** 中随时恢复。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/v07/discover-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/screenshots/v07/discover-light.png">
  <img src="docs/screenshots/v07/discover-light.png" alt="发现页公开技能目录与清爽筛选栏" width="100%">
</picture>

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/v07/package-dark.png">
        <source media="(prefers-color-scheme: light)" srcset="docs/screenshots/v07/package-light.png">
        <img src="docs/screenshots/v07/package-light.png" alt="技能包统一阅读弹窗">
      </picture>
      <br><sub><b>技能包阅读弹窗</b>：在说明、源码与附带脚本文件间自由切换</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/v07/diff-dark.png">
        <source media="(prefers-color-scheme: light)" srcset="docs/screenshots/v07/diff-light.png">
        <img src="docs/screenshots/v07/diff-light.png" alt="行级技能更新差异预览">
      </picture>
      <br><sub><b>行级更新差异</b>：高亮新增与删改行，确认后自动备份再更新</sub>
    </td>
  </tr>
</table>

### 4. 五源一键创建与五维质量评估

在 **创建** 页可从 **描述需求**、**DSH 对话**、**任务记录**、**文档**（Markdown / TXT / DOCX / PPTX / PDF）或 **GitHub 仓库** 生成规范的技能草稿。安装前可在线编辑 `SKILL.md`，自动执行隐藏字符与凭据读取等静态安全扫描，并运行 **五维质量评估**（安全性、完整性、可执行性、成本意识、可维护性）。

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/v07/create-dark.png">
        <source media="(prefers-color-scheme: light)" srcset="docs/screenshots/v07/create-light.png">
        <img src="docs/screenshots/v07/create-light.png" alt="五源创建技能页面">
      </picture>
      <br><sub><b>五源创建技能</b>：从文档、对话、任务或 GitHub 仓库提炼可复用草稿</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/v07/evaluation-dark.png">
        <source media="(prefers-color-scheme: light)" srcset="docs/screenshots/v07/evaluation-light.png">
        <img src="docs/screenshots/v07/evaluation-light.png" alt="静态安全扫描与五维质量评估">
      </picture>
      <br><sub><b>安全扫描与五维评估</b>：支持定位高风险代码行并输出五维质量报告</sub>
    </td>
  </tr>
</table>

### 5. 使用情况看板与极简设置

- **使用情况看板**：点击顶栏 **使用情况** 查看当前库近 30 天调用次数、技能活跃率、图谱覆盖率、评估覆盖率与调用排行，点击任意条目直达对应技能详情。
- **极简设置页**：主区聚焦全宽 **向量模型** 卡片（内置硅基流动免费预设、OpenAI、Ollama 一键填充与连接测试），**独立模型 API / 路由 API / GitHub 镜像 / 结构化输出** 折叠归入 **高级设置**，顶部提供一键网络与 GitHub 配额诊断。

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/v07/usage-dark.png">
        <source media="(prefers-color-scheme: light)" srcset="docs/screenshots/v07/usage-light.png">
        <img src="docs/screenshots/v07/usage-light.png" alt="30 天使用情况看板">
      </picture>
      <br><sub><b>使用情况看板</b>：洞察高频技能与长期闲置技能</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/v07/settings-dark.png">
        <source media="(prefers-color-scheme: light)" srcset="docs/screenshots/v07/settings-light.png">
        <img src="docs/screenshots/v07/settings-light.png" alt="向量模型与极简设置页">
      </picture>
      <br><sub><b>极简设置页</b>：向量模型主卡开箱可配，高级选项按需展开</sub>
    </td>
  </tr>
</table>

<details>
<summary>查看浅色主题与深青翠暗色主题双模式对比</summary>

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/v07/library-light.png" alt="浅色主题界面">
      <br><sub>浅色主题</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/v07/library-dark.png" alt="深青翠暗色主题界面">
      <br><sub>同源深青翠暗色主题</sub>
    </td>
  </tr>
</table>

</details>

---

## 模型与数据安全

- **主模型直接复用**：路由、建图分析、创建与质量评估默认复用你当前或选定的 DSH 模型，运行在受限推理任务中，仅继承模型配置，不读取原对话上下文或工具权限。
- **建图向量模型就地引导**：首次点击 **建图 / 更新图谱** 时若尚未配置向量模型，会弹出向导，支持一键选择 **硅基流动 `BAAI/bge-m3`**（免费额度以 [硅基流动模型页](https://www.siliconflow.cn/models/BAAI%2Fbge-m3) 为准）、**OpenAI**、本地 **Ollama** 或其他 OpenAI 兼容接口，验证通过后再自动保存并开始建图。
- **日常功能零向量依赖**：浏览已有图谱、发现、安装、创建、质量评估以及未建图时的自动路由均不依赖向量模型；构建向量索引后，路由会自动优先复用。
- **凭据安全与无损卸载**：所有 API Key 与 GitHub Token 均存储在 DSH 宿主凭据服务，前端不回显，仓库内不含任何预置凭据；断开技能库或卸载插件不会删除本地技能与分析记录。

<details>
<summary>查看本地数据保存路径一览</summary>

| 数据项 | 默认保存路径 |
| :--- | :--- |
| 我的技能库（DSH 个人技能） | `DSH_HOME/skills/` |
| 独立分类技能库 | `DSH_HOME/skillnet/libraries/<库名>/skills/` |
| 库连接与非敏感配置 | `DSH_HOME/skillnet/workspace.json`、`settings.json` |
| 建图 / 创建 / 评估任务与结果 | `DSH_HOME/skillnet/tasks/`、`results/`、`artifacts/` |
| 预览暂存与安装记录 | `DSH_HOME/skillnet/staging/`、`installations/` |
| 技能图谱快照与缓存 | 对应技能目录下的 `.skillnet/` |
| 使用频次统计 | `DSH_HOME/skillnet/usage.jsonl` |

</details>

---

## 常见问题

- **安装后侧边栏看不到 SkillNet？**
  确认在 DSH 插件管理页已点击 **立即启用**，并刷新界面或重启一次 DSH 桌面端。
- **初始化安装依赖较慢或超时？**
  在 **初始化 SkillNet** 页面将下载源切换为 **清华镜像（推荐）** 后重新点击安装；或通过环境变量 `DSH_SKILLNET_PYTHON` 指向已安装 `skillnet-ai[ui,graph,dsh]==0.1.5` 的本机环境。
- **发现页偶发超时或 GitHub 下载受限？**
  列表请求已内置 5 分钟缓存和 504 降量重试，可点击列表右上角 **刷新** 或切换关键词检索；如频繁下载，建议在 **设置 → 高级设置 → GitHub 与目录服务** 中配置 GitHub Token 或下载镜像。
- **不建图能使用自动路由吗？**
  可以。普通选用和默认对话路由均不要求先建图；建图后可解锁关系图谱浏览、跨技能组合推理与更快的向量初筛。

---

## 开发与测试

仓库采用三层结构：`client/` 为共享宿主 React 的前端源码（通过 `npm run build` 打包输出至 `src/panel.js`），`src/` 为 DSH 插件服务、任务调度与工具注册层，`python/` 为固定版本 `skillnet-ai` 的适配层。

```powershell
npm ci
npm run typecheck
npm run build
npm run check
npm test
```

- 在已安装桌面端 DSH 的 Windows 环境中，运行 `npm run capture:showcase` 可在隔离 profile 下重新采集全套 2× 高清浅/深色展示截图。
- 如需按模块关闭特定扩展特性，可在 `DSH_HOME/skillnet/settings.json` 中配置 `"features"`（例如 `{"m8": false}`），或设置环境变量 `DSH_SKILLNET_DISABLE_FEATURES=m8,m11`。

## 致谢与许可

- 上游项目：[zjunlp/SkillNet](https://github.com/zjunlp/SkillNet)，工作台前端来源版本记录于 [UPSTREAM.json](client/upstream/UPSTREAM.json)。
- 本项目基于 [MIT License](LICENSE) 开源，第三方声明见 [NOTICE](NOTICE)。

---
---

<a id="english"></a>

<div align="center">

<p>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/skillnet-logo-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/skillnet-logo-light.png">
    <img src="docs/assets/skillnet-logo-light.png" alt="SkillNet" width="240">
  </picture>
</p>

<h2>SkillNet for DeepSeek Harness (English)</h2>

<p>
  <strong>Bring reusable skills natively into DeepSeek Harness: discover, map relationships, auto-route across libraries, and author new skills in one workbench.</strong>
</p>

<p>
  <a href="#top">简体中文 ↑</a> &nbsp;|&nbsp; <strong>English</strong>
</p>

<p>
  <a href="#highlights">Highlights</a> &nbsp;|&nbsp;
  <a href="#quick-start">Quick Start</a> &nbsp;|&nbsp;
  <a href="#feature-tour">Feature Tour</a> &nbsp;|&nbsp;
  <a href="#models--data-security">Models &amp; Data</a> &nbsp;|&nbsp;
  <a href="#faq">FAQ</a> &nbsp;|&nbsp;
  <a href="#development--testing">Development</a>
</p>

</div>

---

### Highlights

As your collection of agent skills grows from a handful to dozens or hundreds, finding, updating, and composing them becomes hard. **SkillNet for DeepSeek Harness** integrates the full [SkillNet](https://github.com/zjunlp/SkillNet) lifecycle directly into native [DeepSeek Harness (DSH)](https://github.com/deepseek-ai/deepseek-harness) slots—with no standalone web server and no duplicate LLM API keys required.

- **In-Chat Auto-Routing & Direct Cross-Library Loading**: Toggle **Routing** right from the toolbar to match and load relevant skills automatically in chat, or use the composer quick picker to reference standalone libraries directly without copying files into your personal folder.
- **Visual Skill Graph & Resumable High-Concurrency Builds**: Combine embedding shortlisting with LLM verification to uncover *compose* and *similar* relationships with line-level `SKILL.md` evidence jumps. Graph builds use AIMD adaptive concurrency, a 4-stage live progress monitor, and resumable SQLite checkpoints.
- **Fast Public Discovery & Line-Level Updates**: Browse the SkillNet catalog with 5-minute warm caching, manual refresh, and automatic 504 page-size halving retries. Inspect full packages and security scans before installing, and preview line-by-line diffs with automatic backup before updating.
- **Five-Source Skill Authoring & 5-Dimension Evaluation**: Generate `SKILL.md` drafts from prompts, DSH conversations, task logs, documents (Markdown / TXT / DOCX / PPTX / PDF), or GitHub repositories, then edit inline and run single or batch 5-dimension quality evaluations.
- **Native Look & Credential Isolation**: Follows DSH light / sage-teal dark themes and Chinese / English locales, reuses your active DSH model by default, and stores all secrets exclusively in the DSH credential service.

---

### Quick Start

#### Prerequisites

- **DeepSeek Harness**: Verified on `0.2.2-rc.5` (compatible with `>=0.2.2-rc.1 <0.3.0`)
- **Python**: `Python 3.10+` (or `uv`) installed locally; the plugin installs pinned `skillnet-ai==0.1.5` into an isolated virtual environment
- **Node.js**: `22.19+` (only required when building from source)

#### Install in 3 Steps

1. In DSH, open **Plugins → Add plugin**:
   - From npm: enter `dsh-skillnet`.
   - From a local directory: enter the absolute path to the plugin root.
2. Enable the plugin and open **SkillNet** from the sidebar.
3. On first launch, the **Initialize SkillNet** wizard lets you pick **PyPI** or **Tsinghua Mirror** and click **Start installation** to set up isolated runtime dependencies in about a minute.

<details>
<summary>Build from source, install from .tgz, or reuse an existing Python environment</summary>

```sh
npm ci
npm run build
npm pack
```

Add either the built repository root or the extracted `package` folder from the `.tgz` archive to DSH. To reuse an existing interpreter that already has `skillnet-ai[ui,graph,dsh]==0.1.5`, set `DSH_SKILLNET_PYTHON` to that interpreter path before launching DSH.

</details>

---

### Feature Tour

#### 1. My Library, Relationship Graph & Live Build Monitor

Connects automatically to your DSH personal skill folder (**My Library**) and lets you create or link additional standalone libraries under **Manage**.

- Explore 1-hop / 2-hop relationship graphs or searchable tables, click any edge for scenarios and click line chips (`L5`, `L7`) to jump straight to source evidence in `SKILL.md`.
- Large graph builds adapt concurrency dynamically (AIMD), display a live **4-stage progress monitor**, and save checkpoints continuously so cancelled or rate-limited runs can resume without repeating finished work.

#### 2. In-Chat Routing Toggle & Quick Skill Picker

- Toggle **Routing** in the workbench toolbar at any time. Turning it off dynamically unregisters the routing tools and prompt instructions across restarts while keeping library browsing, graph building, and manual selection intact.
- Use the chat composer quick picker to search across libraries and attach skills directly to your draft without duplicating files.

#### 3. Discover, Package Reader & Safe Updates

- Browse or search the public SkillNet catalog with progressive filter disclosure (**More filters**), 5-minute response caching, manual **Refresh**, and resilient 504 retries.
- Preview rendered instructions, raw `SKILL.md`, and bundled scripts in one modal before installing; review line-by-line diffs before updating managed skills, and restore removed installations from **Manage → Removed skills**.

#### 4. Five-Source Authoring & 5-Dimension Quality Evaluation

- Generate editable `SKILL.md` drafts from natural-language prompts, DSH conversations, task logs, office documents, or GitHub repositories.
- Catch suspicious patterns (such as hidden Unicode characters or credential reads) with line-level jump links, and score skills across five dimensions: *Safety*, *Completeness*, *Executability*, *Cost Awareness*, and *Maintainability*—individually or via **Batch evaluate**.

#### 5. Usage Telemetry & Focused Settings

- Open **Usage** to inspect 30-day invocation counts, active rate, graph coverage, evaluation coverage, usage rankings, and unused skills.
- **Settings** puts the **Embedding Model** card front and center (with one-click presets for SiliconFlow free tier, OpenAI, and local Ollama), tucks independent LLM/routing APIs, GitHub mirrors, and structured output under collapsible **Advanced settings**, and provides one-click network & GitHub quota diagnostics.

---

### Models & Data Security

- **Host Model Reuse**: Routing, graph analysis, authoring, and evaluation reuse your active or selected DSH model in isolated inference calls without inheriting conversation history or tool permissions.
- **Guided Embedding Setup for Graph Builds**: Clicking **Build / Update graph** without an embedding provider opens an inline setup modal supporting SiliconFlow `BAAI/bge-m3` ([model page](https://www.siliconflow.cn/models/BAAI%2Fbge-m3)), OpenAI, local Ollama, or any OpenAI-compatible endpoint.
- **Zero Embedding Requirement for Daily Use**: Viewing existing graphs, discovering, installing, authoring, evaluating, and model-based routing all work without configuring an embedding service.
- **Credentials & Non-Destructive Removal**: Secrets are stored solely in the DSH credential store and never written to plugin metadata. Disconnecting a library or uninstalling the plugin never deletes your skill files or analysis data.

<details>
<summary>Default local storage paths</summary>

| Data | Default Path |
| :--- | :--- |
| Personal library | `DSH_HOME/skills/` |
| Standalone libraries | `DSH_HOME/skillnet/libraries/<name>/skills/` |
| Workspace & non-secret settings | `DSH_HOME/skillnet/workspace.json`, `settings.json` |
| Build / create / evaluation jobs | `DSH_HOME/skillnet/tasks/`, `results/`, `artifacts/` |
| Staging & installation records | `DSH_HOME/skillnet/staging/`, `installations/` |
| Graph snapshots & caches | `<library-dir>/.skillnet/` |
| Usage telemetry | `DSH_HOME/skillnet/usage.jsonl` |

</details>

---

### FAQ

- **SkillNet does not appear in the sidebar after installation**: Make sure the plugin is enabled in DSH **Plugins**, then reload or restart DSH.
- **Initial dependency setup is slow or times out**: Switch the package index to **Tsinghua Mirror** in the setup wizard, or point `DSH_SKILLNET_PYTHON` to an existing Python environment with `skillnet-ai[ui,graph,dsh]==0.1.5`.
- **Discover page hits transient 504 errors or GitHub rate limits**: The catalog layer caches pages for 5 minutes and halves page size on 504 retries. You can click **Refresh**, try keyword search, or add a GitHub token / mirror in **Settings → Advanced settings**.
- **Does automatic routing require a graph first?** No—both manual selection and default routing work without a graph; building a graph adds relationship visualization, multi-skill composition hints, and faster vector shortlisting.

---

### Development & Testing

The repository is organized into three layers: `client/` (React UI bundled into `src/panel.js` via `npm run build`), `src/` (DSH plugin service, task runner, and tool registration), and `python/` (pinned `skillnet-ai` adapter).

```powershell
npm ci
npm run typecheck
npm run build
npm run check
npm test
```

- On Windows with desktop DSH installed, run `npm run capture:showcase` to regenerate the full set of 2× light and dark showcase screenshots in isolated profiles.
- Individual modules can be toggled off via `"features"` in `DSH_HOME/skillnet/settings.json` (e.g. `{"m8": false}`) or `DSH_SKILLNET_DISABLE_FEATURES=m8,m11`.

### Acknowledgements & License

- Upstream project: [zjunlp/SkillNet](https://github.com/zjunlp/SkillNet). The synced workbench revision is tracked in [UPSTREAM.json](client/upstream/UPSTREAM.json).
- Licensed under the [MIT License](LICENSE). See [NOTICE](NOTICE) for third-party notices.

<div align="center">
  <br>
  <a href="#top">↑ 返回顶部 / Back to Top</a>
</div>
