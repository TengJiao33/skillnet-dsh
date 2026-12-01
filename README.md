<a id="top"></a>

<div align="center">

<p>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/TengJiao33/skillnet-dsh/main/docs/assets/skillnet-logo-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/TengJiao33/skillnet-dsh/main/docs/assets/skillnet-logo-light.png">
    <img src="https://raw.githubusercontent.com/TengJiao33/skillnet-dsh/main/docs/assets/skillnet-logo-light.png" alt="SkillNet" width="280">
  </picture>
</p>

<h1>SkillNet for DeepSeek Harness</h1>

<p>
  <strong>将 SkillNet 引入 DeepSeek Harness，在桌面端完成本地技能的组织、关系分析、对话调用与持续沉淀。</strong>
</p>

<p>
  <a href="https://github.com/TengJiao33/skillnet-dsh/blob/main/package.json"><img src="https://img.shields.io/badge/version-0.7.1-078b6b.svg" alt="Version 0.7.1"></a>
  <a href="https://github.com/deepseek-ai/deepseek-harness"><img src="https://img.shields.io/badge/DSH-0.2.2--rc.5-1d7660.svg" alt="DeepSeek Harness 0.2.2-rc.5"></a>
  <a href="https://github.com/zjunlp/SkillNet"><img src="https://img.shields.io/badge/skillnet--ai-0.1.5-223744.svg" alt="skillnet-ai 0.1.5"></a>
  <a href="https://github.com/TengJiao33/skillnet-dsh/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-MIT-4e7388.svg" alt="MIT License"></a>
</p>

<p>
  <strong>简体中文</strong> &nbsp;|&nbsp; <a href="#english">English ↓</a>
</p>

<p>
  <a href="#项目背景">项目背景</a> &nbsp;|&nbsp;
  <a href="#快速安装">快速安装</a> &nbsp;|&nbsp;
  <a href="#工作流程">工作流程</a> &nbsp;|&nbsp;
  <a href="#模型与数据">模型与数据</a> &nbsp;|&nbsp;
  <a href="#常见问题">常见问题</a> &nbsp;|&nbsp;
  <a href="#开发与许可">开发与许可</a>
</p>

<br>

<img src="https://raw.githubusercontent.com/TengJiao33/skillnet-dsh/main/docs/screenshots/v07/library-light.png" alt="SkillNet 我的技能库与技能关系图" width="100%">

</div>

---

## 项目背景

当本地只有几个 `SKILL.md` 时，直接用文件夹管理就足够清晰。随着使用场景增多，技能积累到几十甚至上百个以后，很多问题会逐渐浮现：哪些技能已经安装、彼此之间如何配合、对话时该调用哪一个，以及怎样把现成的文档和对话整理为可复用的技能，都很难再单靠记忆维护。

**SkillNet for DeepSeek Harness** 将 [SkillNet](https://github.com/zjunlp/SkillNet) 的完整工作流直接融入 [DeepSeek Harness (DSH)](https://github.com/deepseek-ai/deepseek-harness) 桌面端。插件适配浅色与深色主题及中英文界面，默认复用你当前在 DSH 中使用的模型，无需单独启动 Web 服务，也不必额外配置主模型密钥。

---

## 快速安装

- **环境要求**：DeepSeek Harness `0.2.2+`，本机已安装 `Python 3.10+`（或 `uv`）。

1. 在 DSH 中打开 **插件 → 添加插件**，输入 `skillnet-dsh`（或本地插件目录的绝对路径）。
2. 点击 **立即启用**，随后从左侧栏进入 **SkillNet**。
3. 首次打开会进入 **初始化 SkillNet** 向导，选择下载源（PyPI 官方源或国内镜像）并点击 **开始安装**。组件会安装在插件独立的运行环境中，不影响本机其他 Python 环境。

<div align="center">
  <img src="https://raw.githubusercontent.com/TengJiao33/skillnet-dsh/main/docs/screenshots/v07/setup-light.png" alt="首次使用初始化向导" width="460">
</div>

<details>
<summary>从源码构建或复用本机已有 Python 环境</summary>

```sh
npm ci
npm run build
npm pack
```

可将构建后的仓库根目录或 `.tgz` 解压后的 `package` 目录直接添加到 DSH。若本机已准备好包含 `skillnet-ai[ui,graph,dsh]==0.1.5` 的 Python 环境，可在启动 DSH 前设置环境变量 `DSH_SKILLNET_PYTHON` 指向该解释器路径。

</details>

---

## 工作流程

### 1. 组织本地技能与构建关系图

首次进入会自动连接 DSH 个人技能目录（显示为 **我的技能库**）。需要按领域或项目区分时，可通过 **管理 → 新建技能库** 创建独立目录，或关联本地已有技能文件夹。

- **关系图谱与源码溯源**：点击 **建图 / 更新图谱**，分析本地技能之间的「可组合」与「相似」关系，并以一跳 / 两跳网图或列表呈现。点击连线可查看适用场景与说明，点击行号标签（如 `L5`、`L7`）可直接定位到 `SKILL.md` 对应原文。
- **实时进度与断点续建**：建图在后台运行，支持查看分阶段实时进度与并发状态；进度会持续保存，中途取消后可在 **建图记录** 中从已保存进度继续。

<img src="https://raw.githubusercontent.com/TengJiao33/skillnet-dsh/main/docs/screenshots/v07/relation-light.png" alt="关系详情与源码行号定位" width="100%">

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="https://raw.githubusercontent.com/TengJiao33/skillnet-dsh/main/docs/screenshots/v07/build-monitor-light.png" alt="建图进度窗口">
      <br><sub><b>建图进度</b>：实时查看当前阶段、缓存复用与并发速度</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <img src="https://raw.githubusercontent.com/TengJiao33/skillnet-dsh/main/docs/screenshots/v07/build-history-light.png" alt="建图记录">
      <br><sub><b>建图记录</b>：展开每次建图耗时与详情，中断后可直接继续</sub>
    </td>
  </tr>
</table>

### 2. 在对话中自动路由与快捷选用

技能组织好之后，可以在日常对话中自然地投入使用：

- **自动路由**：顶栏的 **路由** 开关默认开启。提出任务时，SkillNet 会从当前或指定的技能库中匹配并加载合适技能，并以折叠卡片呈现结果。不需要自动触发时可随时关闭开关，不影响技能库管理与手动选用。
- **快捷选用**：已有明确目标时，点击聊天输入框旁的选技按钮即可跨库检索并将技能加入当前草稿，无需复制到个人目录。

<table>
  <tr>
    <td width="58%" align="center" valign="top">
      <img src="https://raw.githubusercontent.com/TengJiao33/skillnet-dsh/main/docs/screenshots/v07/route-light.png" alt="对话内路由结果卡片">
      <br><sub><b>对话内路由卡片</b>：展示匹配的技能来源、摘要与加载状态</sub>
    </td>
    <td width="42%" align="center" valign="top">
      <img src="https://raw.githubusercontent.com/TengJiao33/skillnet-dsh/main/docs/screenshots/v07/quick-picker-light.png" alt="输入框快捷选技">
      <br><sub><b>输入框快捷选技</b>：按技能库筛选并直接加入当前对话</sub>
    </td>
  </tr>
</table>

### 3. 发现公开技能与版本更新

在 **发现** 页可以按分类、星标或语义检索 SkillNet 公开目录中的技能。

- **先看后装**：点击 **查看** 可在一个窗口内阅读说明、`SKILL.md` 源码、附带文件及目录评估；点击 **下载** 后可自由选择安装到哪个技能库。
- **对比更新与恢复**：已安装的技能支持 **检查更新**，逐行对比改动并在备份后更新；卸载后的技能也可在 **管理 → 已移除技能** 中恢复。

<img src="https://raw.githubusercontent.com/TengJiao33/skillnet-dsh/main/docs/screenshots/v07/discover-light.png" alt="发现页公开技能目录" width="100%">

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="https://raw.githubusercontent.com/TengJiao33/skillnet-dsh/main/docs/screenshots/v07/package-light.png" alt="技能包预览">
      <br><sub><b>技能包预览</b>：安装前查阅说明文档、源码与附带脚本</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <img src="https://raw.githubusercontent.com/TengJiao33/skillnet-dsh/main/docs/screenshots/v07/diff-light.png" alt="更新对比">
      <br><sub><b>更新对比</b>：逐行核对改动内容，确认后备份并更新</sub>
    </td>
  </tr>
</table>

### 4. 创建技能与质量评估

遇到值得复用的工作流或参考资料，可以在 **创建** 页从 **描述需求**、**DSH 对话**、**任务记录**、**文档**（Markdown / TXT / DOCX / PPTX / PDF）或 **GitHub 仓库** 生成技能草稿。

安装前可在弹窗内直接编辑 `SKILL.md`、查看安全检查结果，并从安全性、完整性、可执行性、成本意识、可维护性五个维度评估质量；也可以在技能列表右上角点击 **批量评估**，统一体检整个技能库。

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="https://raw.githubusercontent.com/TengJiao33/skillnet-dsh/main/docs/screenshots/v07/create-light.png" alt="创建技能">
      <br><sub><b>创建技能</b>：从对话、文档或代码仓库生成可编辑草稿</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <img src="https://raw.githubusercontent.com/TengJiao33/skillnet-dsh/main/docs/screenshots/v07/evaluation-light.png" alt="安全检查与质量评估">
      <br><sub><b>检查与评估</b>：查看安全提醒与五维质量报告</sub>
    </td>
  </tr>
</table>

### 5. 使用情况与设置

- **使用情况**：点击顶栏 **使用情况**，回顾近 30 天调用频次、活跃比例、图谱与评估覆盖率，以及常用和闲置技能清单。
- **设置**：**设置** 页将建图所需的 **向量模型** 放在主卡片（内置硅基流动、OpenAI、Ollama 预设与连接测试）；独立 API、GitHub 镜像等高级项收在折叠区，顶部提供网络与配额检查。

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="https://raw.githubusercontent.com/TengJiao33/skillnet-dsh/main/docs/screenshots/v07/usage-light.png" alt="使用情况">
      <br><sub><b>使用情况</b>：统计近 30 天调用频次与技能库覆盖情况</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <img src="https://raw.githubusercontent.com/TengJiao33/skillnet-dsh/main/docs/screenshots/v07/settings-light.png" alt="设置页面">
      <br><sub><b>设置</b>：常用向量模型集中配置，高级选项按需展开</sub>
    </td>
  </tr>
</table>

<details>
<summary>查看浅色与深色主题对照</summary>

<table>
  <tr>
    <td width="50%" align="center">
      <img src="https://raw.githubusercontent.com/TengJiao33/skillnet-dsh/main/docs/screenshots/v07/library-light.png" alt="浅色主题">
      <br><sub>浅色主题</sub>
    </td>
    <td width="50%" align="center">
      <img src="https://raw.githubusercontent.com/TengJiao33/skillnet-dsh/main/docs/screenshots/v07/library-dark.png" alt="深色主题">
      <br><sub>深色主题</sub>
    </td>
  </tr>
</table>

</details>

---

## 模型与数据

- **模型复用**：默认复用你在 DSH 中选择的模型，无需额外填写大模型 API 密钥。
- **向量模型**：仅在建图时需要向量模型；首次点击 **建图 / 更新图谱** 时会引导配置（支持硅基流动 `BAAI/bge-m3`、OpenAI、本地 Ollama 及其他 OpenAI 兼容接口，免费额度见 [硅基流动模型页](https://www.siliconflow.cn/models/BAAI%2Fbge-m3)）。发现、安装、创建、评估以及未建图时的自动路由均不依赖向量模型。
- **凭据与本地文件**：所有密钥均保存在 DSH 凭据服务中。断开技能库或卸载插件不会删除你本地的技能文件与分析数据。

<details>
<summary>默认本地存储位置</summary>

| 数据项 | 路径 |
| :--- | :--- |
| 我的技能库（DSH 个人技能） | `DSH_HOME/skills/` |
| 独立技能库 | `DSH_HOME/skillnet/libraries/<库名>/skills/` |
| 插件配置、任务与使用记录 | `DSH_HOME/skillnet/` |
| 关系图谱快照与缓存 | 对应技能目录下的 `.skillnet/` |

</details>

---

## 常见问题

- **安装后侧边栏没有出现 SkillNet？**
  请确认在 DSH 插件页已点击 **立即启用**，并刷新界面或重启一次 DSH。
- **初始化下载依赖较慢或失败？**
  建议在初始化页切换 **国内镜像**，也可展开 **查看安装日志** 排查代理问题，或通过 `DSH_SKILLNET_PYTHON` 指定本机已准备好的 Python 环境。
- **发现页偶发超时或 GitHub 下载受限？**
  可点击列表右上角 **刷新** 或尝试关键词检索；频繁下载建议在 **设置 → 高级设置** 中配置 GitHub Token 或下载镜像。
- **未建图时可以使用自动路由吗？**
  可以。默认路由与手动选用均不依赖图谱；建图后可额外使用关系图浏览与向量检索加速。

---

## 开发与许可

项目由 `client/`（React 前端，打包输出至 `src/panel.js`）、`src/`（DSH 插件服务与工具注册）和 `python/`（`skillnet-ai` 适配层）组成。

```powershell
npm ci
npm run typecheck
npm run build
npm run check
npm test
```

- 上游项目：[zjunlp/SkillNet](https://github.com/zjunlp/SkillNet)，工作台前端版本见 [UPSTREAM.json](https://github.com/TengJiao33/skillnet-dsh/blob/main/client/upstream/UPSTREAM.json)。
- 本项目采用 [MIT License](https://github.com/TengJiao33/skillnet-dsh/blob/main/LICENSE) 开源，第三方声明见 [NOTICE](https://github.com/TengJiao33/skillnet-dsh/blob/main/NOTICE)。

---
---

<a id="english"></a>

<div align="center">

<p>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/TengJiao33/skillnet-dsh/main/docs/assets/skillnet-logo-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/TengJiao33/skillnet-dsh/main/docs/assets/skillnet-logo-light.png">
    <img src="https://raw.githubusercontent.com/TengJiao33/skillnet-dsh/main/docs/assets/skillnet-logo-light.png" alt="SkillNet" width="240">
  </picture>
</p>

<h2>SkillNet for DeepSeek Harness (English)</h2>

<p>
  <strong>Bring SkillNet into DeepSeek Harness to organize local skills, map relationships, invoke them in chat, and author new ones from existing work.</strong>
</p>

<p>
  <a href="#top">简体中文 ↑</a> &nbsp;|&nbsp; <strong>English</strong>
</p>

<p>
  <a href="#background">Background</a> &nbsp;|&nbsp;
  <a href="#installation">Installation</a> &nbsp;|&nbsp;
  <a href="#workflow">Workflow</a> &nbsp;|&nbsp;
  <a href="#models--data">Models &amp; Data</a> &nbsp;|&nbsp;
  <a href="#faq">FAQ</a> &nbsp;|&nbsp;
  <a href="#development--license">Development</a>
</p>

</div>

---

### Background

A small folder of `SKILL.md` files is easy to maintain by hand. Once your collection grows to dozens or hundreds of skills across different projects, it becomes harder to keep track of what is installed, see which skills work together, pick the right one in chat, or turn proven documents and conversations into reusable skills.

**SkillNet for DeepSeek Harness** integrates [SkillNet](https://github.com/zjunlp/SkillNet) directly into the [DeepSeek Harness (DSH)](https://github.com/deepseek-ai/deepseek-harness) desktop app. It follows the host light / dark theme and language settings and reuses your active DSH model by default—no separate web server or duplicate LLM API keys required.

---

### Installation

- **Requirements**: DeepSeek Harness `0.2.2+` and `Python 3.10+` (or `uv`) installed locally.

1. Open **Plugins → Add plugin** in DSH and enter `skillnet-dsh` (or the absolute path to a local checkout).
2. Enable the plugin and open **SkillNet** from the sidebar.
3. On first open, choose **PyPI** or **China Mirror** in the **Initialize SkillNet** wizard and click **Start setup**. Dependencies are installed into an isolated environment inside the plugin directory without affecting your system Python.

<details>
<summary>Build from source or reuse an existing Python environment</summary>

```sh
npm ci
npm run build
npm pack
```

Add either the built repository root or the extracted `package` directory from the `.tgz` archive to DSH. To reuse an existing interpreter with `skillnet-ai[ui,graph,dsh]==0.1.5`, set `DSH_SKILLNET_PYTHON` before launching DSH.

</details>

---

### Workflow

#### 1. Organize Local Skills & Build Relationship Graphs

On first launch, SkillNet connects to your DSH personal skill folder (**My Library**). Under **Manage**, you can create separate libraries by topic or link existing local folders.

- **Relationship graph & source links**: Click **Build / Update graph** to analyze *compose* and *similar* relationships in 1-hop / 2-hop graph or table views. Select an edge to inspect scenarios and click line chips (`L5`, `L7`) to jump directly into `SKILL.md`.
- **Live progress & resumable builds**: Graph builds run in the background with a live 4-stage monitor; progress is saved continuously so cancelled runs can resume from **Build history**.

#### 2. Auto-Routing & Quick Selection in Chat

- **Automatic routing**: The toolbar **Routing** switch is enabled by default so tasks in chat automatically match and load relevant skills, shown as collapsible cards. Toggle it off anytime without affecting library management or manual selection.
- **Quick picker**: Click the picker next to the chat composer to search across libraries and attach skills directly to your draft without copying files into your personal folder.

#### 3. Discover Public Skills & Update Safely

- Browse or search the public SkillNet catalog by category, stars, or semantic query.
- Click **View** to inspect formatted instructions, raw `SKILL.md`, bundled scripts, and catalog evaluations before installing; review line-by-line diffs with automatic backup before updating; recover removed packages from **Manage → Removed skills**.

#### 4. Author New Skills & Evaluate Quality

- Generate editable `SKILL.md` drafts from prompts, DSH conversations, task logs, documents (Markdown / TXT / DOCX / PPTX / PDF), or GitHub repositories.
- Review safety findings and run 5-dimension quality evaluations (*Safety*, *Completeness*, *Executability*, *Cost Awareness*, and *Maintainability*) individually or across a library via **Batch evaluate**.

#### 5. Usage & Settings

- **Usage**: View 30-day invocation counts, active rate, graph and evaluation coverage, usage rankings, and unused skills.
- **Settings**: Keeps **Embedding Model** configuration (SiliconFlow, OpenAI, and Ollama presets with connection testing) on the main card, with independent APIs and GitHub mirrors tucked under **Advanced settings**.

---

### Models & Data

- **Host model reuse**: Reuses your active or selected DSH model by default with no separate LLM API key required.
- **Embedding model**: Only required for building relationship graphs; clicking **Build / Update graph** opens a guided setup supporting SiliconFlow `BAAI/bge-m3` ([model page](https://www.siliconflow.cn/models/BAAI%2Fbge-m3)), OpenAI, local Ollama, or OpenAI-compatible endpoints. Discovery, installation, authoring, evaluation, and default chat routing work without embeddings.
- **Credentials & local files**: Secrets are stored only in the DSH credential service. Disconnecting a library or uninstalling the plugin never deletes your local skill files or analysis data.

<details>
<summary>Default local storage locations</summary>

| Data | Path |
| :--- | :--- |
| Personal library | `DSH_HOME/skills/` |
| Standalone libraries | `DSH_HOME/skillnet/libraries/<name>/skills/` |
| Plugin settings, jobs & usage | `DSH_HOME/skillnet/` |
| Graph snapshots & caches | `<library-dir>/.skillnet/` |

</details>

---

### FAQ

- **SkillNet does not appear in the sidebar**: Verify that the plugin is enabled in DSH **Plugins**, then reload or restart DSH.
- **Initial dependency setup is slow or fails**: Switch to **China Mirror** in the setup wizard, check **Installation log** for proxy issues, or set `DSH_SKILLNET_PYTHON` to an existing Python environment.
- **Discover timeouts or GitHub rate limits**: Click **Refresh**, try keyword search, or configure a GitHub token / mirror under **Settings → Advanced settings**.
- **Does automatic routing require a graph?** No—manual selection and default routing work without a graph; building one adds the relationship view and vector shortlisting.

---

### Development & License

The codebase consists of `client/` (React UI bundled into `src/panel.js`), `src/` (DSH plugin service and tool registration), and `python/` (`skillnet-ai` adapter).

```powershell
npm ci
npm run typecheck
npm run build
npm run check
npm test
```

- Upstream project: [zjunlp/SkillNet](https://github.com/zjunlp/SkillNet). Synced workbench revision: [UPSTREAM.json](https://github.com/TengJiao33/skillnet-dsh/blob/main/client/upstream/UPSTREAM.json).
- Licensed under the [MIT License](https://github.com/TengJiao33/skillnet-dsh/blob/main/LICENSE). See [NOTICE](https://github.com/TengJiao33/skillnet-dsh/blob/main/NOTICE) for third-party notices.

<div align="center">
  <br>
  <a href="#top">↑ 返回顶部 / Back to Top</a>
</div>
