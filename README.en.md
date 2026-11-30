<div align="center">

# SkillNet for DeepSeek Harness

[简体中文](README.md) · **English**

[![Version](https://img.shields.io/badge/version-0.7.0-078b6b.svg)](package.json)
[![DSH](https://img.shields.io/badge/DSH-0.2.2--rc.5-223744.svg)](https://github.com/deepseek-ai/deepseek-harness)
[![SkillNet SDK](https://img.shields.io/badge/skillnet--ai-0.1.5-1a9b8e.svg)](https://github.com/zjunlp/SkillNet)
[![License: MIT](https://img.shields.io/badge/license-MIT-4e7388.svg)](LICENSE)

A native [SkillNet](https://github.com/zjunlp/SkillNet) plugin for [DeepSeek Harness (DSH)](https://github.com/deepseek-ai/deepseek-harness) to discover, organize, analyze, create, and invoke reusable skills inside DSH.

[Overview](#overview) · [Installation](#installation) · [Usage](#usage) · [Models & Local Data](#models--local-data) · [Development](#development)

</div>

![Skill library and relationship graph](docs/screenshots/v07/library-light.png)

> Screenshots are captured at 2× DPI in an isolated DSH 0.2.2-rc.5 desktop profile using deterministic fixtures for model calls and public catalog responses.

---

## Overview

The plugin mounts into native DSH slots, follows the host language (Chinese / English) and light / dark theme, and reuses the current or selected DSH model by default—without running a separate web server or duplicating API keys.

| Area | Capabilities |
| --- | --- |
| **My Library** | Three-column browser for local skills, relationship graphs, and source files with line-level evidence jump, incremental graph builds, and build history |
| **Usage Dashboard** | 30-day call totals, active skill rate, graph & evaluation coverage dials, usage ranking bars, and unused skill list |
| **Discover & Updates** | Browse and filter the public SkillNet catalog with always-on controls, inspect full packages before installing, review line-by-line update diffs, and restore removed installations |
| **Chat Integration** | Quick picker with library switching and search. In-chat routing can load skills from a standalone library or combine multiple libraries, with structured result cards. |
| **Graph & Routing** | Graph builds use embeddings to shortlist candidate relationships. Task matching can use the DSH model before a graph exists. |
| **Create & Evaluate** | Generate and edit `SKILL.md` drafts from prompts, DSH chats, task logs, documents (Markdown / TXT / DOCX / PPTX / PDF), or GitHub repositories, plus 5-dimension quality evaluation |
| **Setup & Diagnostics** | Built-in Python virtual environment setup wizard on first launch; catalog, GitHub quota, and endpoint connectivity checks in Settings |

---

## Installation

- **Tested environment**: DSH **0.2.2-rc.5**, pinned **skillnet-ai==0.1.5**, **Python 3.10+** (or `uv`), and **Node.js 22.19+** when building from source.

1. In DSH, open **Plugins → Add plugin**.
   - For a published npm release, enter `dsh-skillnet`.
   - For a local checkout or extracted package, enter the absolute path to the plugin root directory.
2. Enable the plugin and open **SkillNet** from the sidebar.
3. If the **Prepare Python environment** page appears, choose a package index and click **Install dependencies**. The wizard installs the pinned SDK in an isolated `.venv` and verifies the version automatically.

<details>
<summary>Build from source or install from a .tgz archive</summary>

```sh
npm ci
npm run build
npm pack
```

Add either the built checkout directory or the extracted `package` directory from the `.tgz` archive to DSH. Both support the built-in Python setup wizard.

To reuse an existing environment with `skillnet-ai[ui,graph,dsh]==0.1.5`, set `DSH_SKILLNET_PYTHON` to its interpreter path before launching DSH.

</details>

---

## Usage

### 1. My Library & Relationship Graph

On first launch, the plugin connects to your DSH personal skill directory (`dshHome` → `DSH_HOME` → `~/.dsh/skills`). Use **Manage → New library** to create additional isolated libraries under `DSH_HOME/skillnet/libraries/<name>/skills`, or connect any existing local folder.

- Switch between **Graph** and **List** views and **One hop / Two hops** depth; hover or select edges to inspect relationship summaries and open source evidence lines in the **Relationship details** inspector.
- Click **Build / Update graph** to analyze changes in the background while preserving cached profiles and previous snapshots.

![Relationship details and source evidence](docs/screenshots/v07/relation-light.png)

### 2. Usage Dashboard

Click **Usage** in the library toolbar to review 30-day invocation counts, active rate, graph coverage, evaluation coverage, ranked call distribution, and unused skills. Clicking any skill jumps directly to its inspector.

![Usage telemetry dashboard](docs/screenshots/v07/usage-light.png)

### 3. Discover, Preview & Updates

Search or browse the SkillNet catalog with always-on mode, category, sort, minimum stars, and page-size filters:

- Click **View** to read formatted instructions, raw `SKILL.md`, and bundled files in one dialog.
- Click **Download** to validate structure and choose a destination library before installing.
- Managed installations support **Check for updates** with line-by-line diffs and backup-before-update, plus recovery from **Manage → Removed skills**.

![Discover catalog with always-on filters](docs/screenshots/v07/discover-light.png)

### 4. Chat Routing & Quick Skill Picker

- **Add to chat**: Select skills from the quick picker, skill details, task matching, or the graph. SkillNet prefers the native skill when its source and version match. For direct use, the draft points to the selected library's `SKILL.md` and resource directory with no copy to the personal library.
- **In-chat routing**: Name a standalone library, let SkillNet pick one, or ask it to combine several. The routing tool can load the selected library's instructions and return its resource directory. Cards show recommendations, loaded skills, or blockers, and each skill's invocation policy still applies.

### 5. Create & Quality Evaluation

Use **Create** to turn a prompt, DSH conversation, task log, document (Markdown / TXT / DOCX / PPTX / PDF), or GitHub repository into a skill draft. Edit `SKILL.md` inline and optionally run a 5-dimension evaluation (safety, completeness, executability, cost awareness, maintainability) before installing.

![Create skill page](docs/screenshots/v07/create-light.png)

### More Screenshots

<details>
<summary>Dark theme, package reader, update diff, in-chat routing, and settings</summary>

![Skill library in dark mode](docs/screenshots/v07/library-dark.png)

![Usage dashboard in dark mode](docs/screenshots/v07/usage-dark.png)

![Skill package reader](docs/screenshots/v07/package-light.png)

![Line-by-line package update diff](docs/screenshots/v07/diff-dark.png)

![In-chat routing result](docs/screenshots/v07/route-dark.png)

![Settings and network diagnostics](docs/screenshots/v07/settings-light.png)

</details>

---

## Models & Local Data

- **Model reuse**: Uses the current or selected DSH model by default. Routing, creation, evaluation, and query rewriting run in restricted DSH inference tasks that inherit only the model selection—never full conversation history or tool permissions.
- **Graph builds**: If no embedding model is configured, **Build graph** or **Update graph** opens setup. Choose SiliconFlow `BAAI/bge-m3`, OpenAI, local Ollama, or another OpenAI-compatible endpoint. SkillNet verifies the connection, saves the settings, and resumes the build. See the model page for SiliconFlow's free allowance. [SiliconFlow model page](https://www.siliconflow.cn/models/BAAI%2Fbge-m3)
- **Everyday use**: Browse existing graphs, discover, install, create, evaluate individual skills, and match tasks without embedding settings. Task matching uses a compatible vector index when one is available.
- **Advanced settings**: Save embedding settings directly, or configure independent chat and routing endpoints, GitHub access, download mirrors, or a custom catalog.
- **Storage layout**:
  - Personal skills: `DSH_HOME/skills/`
  - Independent libraries: `DSH_HOME/skillnet/libraries/<name>/skills/`
  - Settings, tasks, results, staging, usage logs: `DSH_HOME/skillnet/`
  - Graph snapshots and caches: `.skillnet/` inside each skill directory
  - Credentials are stored exclusively in the DSH credential service and never echoed back to the UI.

Feature flags can be disabled selectively via `"features"` in `DSH_HOME/skillnet/settings.json` (e.g. `{"m8": false}`) or `DSH_SKILLNET_DISABLE_FEATURES=m8,m11`.

---

## Development

The repository is organized into `client/` (React UI bundled into `src/panel.js` via `npm run build`), `src/` (DSH plugin backend and tools), and `python/` (adapter for the pinned `skillnet-ai` SDK).

After installing Python dependencies, run the full check and test suite:

```powershell
npm ci
npm run typecheck
npm run build
npm run check
npm test
```

On Windows with DSH installed, run `npm run capture:showcase` to regenerate the 2× high-DPI screenshots in an isolated profile.

---

## Credits & License

- Upstream project: [zjunlp/SkillNet](https://github.com/zjunlp/SkillNet) (frontend provenance tracked in [`client/upstream/UPSTREAM.json`](client/upstream/UPSTREAM.json)).
- Licensed under [`LICENSE`](LICENSE); third-party notices in [`NOTICE`](NOTICE).
