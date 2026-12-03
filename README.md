# Skill & Plugin Hub (按需注入管家)

**English** | [中文](#中文)

## English

A zero-dependency tool for AI coding agents (Antigravity, Codex, Claude Code, Cursor, or any agent that reads `.agents/skills/`) that:
1. **Organizes local skills** scattered across `~/.agents`, `~/.codex`, `~/.claude`, `~/.gemini`, and `~/.cursor` into one clean categorized warehouse (`~/.agents/skills/`) with an auto-generated `README.md` index.
2. **Injects only what a project needs** into `<project>/.agents/skills/` after interactive confirmation.
3. **Runs star-ranked `find-skills` during onboarding** whenever your local warehouse cannot fully cover the project's detected tech stack — searching `skills.sh` + GitHub and ranking candidates strictly by **GitHub Stars (desc)** before installing.

### Why
- Loading dozens of skills globally bloats context and degrades agent focus.
- Over time, skills get scattered across multiple agent directories, duplicated, or left with broken symlinks.
- When starting a new project with a stack you haven't used before, your local warehouse may not have matching skills yet.

### Trigger condition
On `SessionStart`, the hook activates **only when the project has no project-level skills** (no `.agents/skills/*/SKILL.md`). It then:
1. Checks if local skills need organizing (loose skills, external unique skills, broken symlinks, or stale index).
2. Detects the project tech stack (`package.json`, `pyproject.toml`, `go.mod`, `Cargo.toml`, `Dockerfile`, etc.) and matches local warehouse skills.
3. If local skills don't cover all detected stack signals (or the warehouse is empty), instructs the agent to run **`find-skills`** (`skill-hub.mjs find --project <root>`) and present community skills **sorted by GitHub Stars descending**.
4. Requires confirmation via an `ask_question` modal before injecting, installing, or organizing anything.

Projects that already have skills are left untouched (zero extra context).

### Install
```bash
git clone https://github.com/buffer121328/skill-hub ~/.gemini/config/plugins/skill-hub
```
Requires Node.js 18+ and `git` (for installing remote GitHub skills). Optional: `gh auth login` or `GITHUB_TOKEN` for higher GitHub API rate limits during `find`.

### Warehouse layout
```
~/.agents/skills/
├── README.md                          # auto-generated index (`reindex`)
├── 01-frontend-ui/<skill>/SKILL.md
├── 02-code-review-dev/<skill>/SKILL.md
└── ...
```
The warehouse is **not** bundled; run `audit` + `organize` to build it from your existing local skills, or `find` + `install` to populate it from high-star community skills.

### CLI
```bash
HUB=~/.gemini/config/plugins/skill-hub/skills/skill-hub/scripts/skill-hub.mjs

# 1. Organize local skills across ~/.agents, ~/.codex, ~/.claude, ~/.gemini, ~/.cursor
node $HUB audit                                         # read-only audit
node $HUB organize                                      # dry-run preview
node $HUB organize --apply --move-external --clean-broken-links --confirmed-by-user
node $HUB reindex                                       # rebuild ~/.agents/skills/README.md

# 2. Project onboarding & local recommendation
node $HUB recommend --project <root>                    # detect stack + uncovered gaps

# 3. Find community skills ranked by GitHub Stars (desc) & install
node $HUB find --project <root> --limit 10              # auto-search uncovered stack
node $HUB find nextjs prisma --limit 10                 # search by keywords
node $HUB install <owner/repo> --skill <skillId> --to both --project <root> --confirmed-by-user

# 4. Inject, inspect, or safely remove project-level skills
node $HUB inject <skill|category...> --mode copy|symlink --confirmed-by-user --project <root>
node $HUB status --project <root>
node $HUB remove <skill...|all> --project <root>
```
- `copy` (default): independent copy with `.skill-hub-origin.json` metadata. `symlink`: stays synced with the warehouse.
- `remove` only deletes skills carrying `.skill-hub-origin.json` or symlinks; native project skills are never touched.
- `install --to both` (default) archives the skill into your categorized warehouse, rebuilds `README.md`, and injects it into the project in one step.

### Compatibility
The CLI and `SKILL.md` are agent-agnostic. The `hooks.json` auto-trigger and confirmation hook are Antigravity features; with other agents, run the CLI or invoke `SKILL.md` directly.

### Safety
A `PreToolUse` hook forces a confirmation prompt on any mutating command (`inject`, `install`, or `organize --apply`) lacking `--confirmed-by-user`.

---

## 中文

一个零外部依赖的 AI 编码助手技能管理工具（Antigravity、Codex、Claude Code、Cursor 等任何读取 `.agents/skills/` 的 Agent 均可使用）：
1. **整理本机 Skills**：一键审计并归类散落在 `~/.agents`、`~/.codex`、`~/.claude`、`~/.gemini`、`~/.cursor` 中的技能，清理失效软链，并自动重建 `~/.agents/skills/README.md` 索引。
2. **项目级按需注入**：识别当前项目技术栈，经弹窗确认后只把需要的技能复制或软链进 `<项目>/.agents/skills/`。
3. **首次引导 + `find-skills`（按 GitHub Stars 排序推荐）**：当本机仓库为空或不足以覆盖当前项目技术栈时，自动聚合搜索 `skills.sh` 与 GitHub 社区技能，**按 GitHub Stars 从高到低**排序推荐，确认后一键归档进本机仓库并注入项目。

### 为什么需要
- 全局加载几十个技能会撑爆上下文、分散 Agent 注意力。
- 长期使用多个 AI 编码工具后，本机技能往往散落各处、重复安装、甚至留下大量失效软链。
- 启动新项目遇到新技术栈时，本机库存可能覆盖不了，需要快速找到高星靠谱的社区技能。

### 触发条件
`SessionStart` 钩子**仅在项目没有项目级 skills 时触发**（即不存在 `.agents/skills/*/SKILL.md`）。触发后会：
1. 检查本机技能是否有未归类散落项、外部独立技能、失效软链或过期索引，并给出整理提示；
2. 扫描项目文件（`package.json`、`pyproject.toml`、`go.mod`、`Cargo.toml`、`Dockerfile` 等）识别技术栈，匹配本机仓库；
3. 当本机库存**不足以覆盖项目技术栈**（或本机仓库为空）时，引导 Agent 运行 **`find-skills`**（`skill-hub.mjs find --project <根目录>`），按 **GitHub Stars 从高到低** 推荐社区技能；
4. 要求 Agent 在执行任何注入、安装或整理落盘前，通过 `ask_question` 弹窗让你勾选确认。

已有项目级技能的项目不会被打扰（零额外上下文消耗）。

### 安装
```bash
git clone https://github.com/buffer121328/skill-hub ~/.gemini/config/plugins/skill-hub
```
需要 Node.js 18+ 和 `git`（用于安装 GitHub 远程技能）。可选：已登录 `gh` CLI 或设置 `GITHUB_TOKEN` 可在 `find` 检索时获得更高的 GitHub API 速率上限。

### 仓库结构
```
~/.agents/skills/
├── README.md                          # 自动生成的技能总索引（`reindex`）
├── 01-frontend-ui/<技能名>/SKILL.md
├── 02-code-review-dev/<技能名>/SKILL.md
└── ...
```
本仓库**不包含**技能本体；你可以用 `audit` + `organize` 整理本机已有技能建库，或用 `find` + `install` 按 Stars 从社区安装沉淀。

### 命令行
```bash
HUB=~/.gemini/config/plugins/skill-hub/skills/skill-hub/scripts/skill-hub.mjs

# 1. 整理本机分散的 Skills（覆盖 ~/.agents / ~/.codex / ~/.claude / ~/.gemini / ~/.cursor）
node $HUB audit                                         # 只读审计
node $HUB organize                                      # 默认 dry-run 预览整理计划
node $HUB organize --apply --move-external --clean-broken-links --confirmed-by-user
node $HUB reindex                                       # 重建 ~/.agents/skills/README.md

# 2. 项目初始化技术栈分析与本机覆盖度检查
node $HUB recommend --project <根目录>

# 3. Find-Skills：按 GitHub Stars 从高到低搜索并安装社区技能
node $HUB find --project <根目录> --limit 10             # 自动针对本机未覆盖的技术栈搜索
node $HUB find nextjs prisma --limit 10                 # 按关键词搜索
node $HUB install <owner/repo> --skill <skillId> --to both --project <根目录> --confirmed-by-user

# 4. 注入、查看状态与安全移除项目级技能
node $HUB inject <技能或分类...> --mode copy|symlink --confirmed-by-user --project <根目录>
node $HUB status --project <根目录>
node $HUB remove <技能...|all> --project <根目录>
```
- `copy`（默认）：独立复制并写入 `.skill-hub-origin.json` 来源标记；`symlink`：软链接，与本机仓库同步。
- `remove` 只删除带 `.skill-hub-origin.json` 标记的技能或软链，**绝不删除项目原生技能**。
- `install --to both`（默认）会一步完成「归档进本机分类仓库 + 重建索引 + 注入当前项目」。

### 兼容性
命令行和 `SKILL.md` 与具体 Agent 无关。`hooks.json` 的自动触发与确认钩子是 Antigravity 的功能；在其他 Agent 中可直接运行命令行或按 `SKILL.md` 流程使用。

### 安全机制
`PreToolUse` 钩子会拦截任何缺少 `--confirmed-by-user` 的变更命令（`inject`、`install`、`organize --apply`），并强制弹窗确认。

## License
MIT
