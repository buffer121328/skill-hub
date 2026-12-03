# Skill & Plugin Hub (按需注入管家)

**English** | [中文](#中文)

## English

A zero-dependency, **agent-agnostic** skill manager for AI coding agents (**Claude Code, Codex, Antigravity, Cursor, OpenCode**, or any agent that reads `.agents/skills/`):
1. **Organize local skills** scattered across `~/.agents`, `~/.codex`, `~/.claude`, `~/.gemini`, and `~/.cursor` into one clean categorized warehouse (`~/.agents/skills/`) with an auto-generated `README.md` index.
2. **Inject only what a project needs** into `<project>/.agents/skills/` after confirmation.
3. **Star-ranked `find-skills`** during onboarding or updates whenever your local warehouse cannot cover the project's detected tech stack — querying `skills.sh` + GitHub and ranking candidates strictly by **GitHub Stars (desc)**.
4. **Update & self-update** — sync outdated project skill copies (local warehouse or upstream GitHub), incrementally re-check newly added project dependencies, and `self-update` `skill-hub` itself from wherever it is installed.

### Install (Works with Any Agent)

Requires **Node.js 18+** and **`git`**. Optional: `gh auth login` or `GITHUB_TOKEN` for higher GitHub API rate limits.

#### 1) Universal CLI (all agents & terminals)
```bash
# Quick global install directly from GitHub (or try once with `npx github:buffer121328/skill-hub --help`)
npm install -g github:buffer121328/skill-hub

# Or clone locally if you also want to symlink SKILL.md into your agents & use `self-update`:
git clone https://github.com/buffer121328/skill-hub ~/skill-hub
cd ~/skill-hub && npm link
# Now you can run `skill-hub` anywhere:
skill-hub --help
```

#### 2) Wire `SKILL.md` into your agent(s)
Pick whichever agent(s) you use (you can enable multiple at the same time):

| Agent | Setup | How to trigger manually |
| :-- | :-- | :-- |
| **Claude Code** | `ln -s ~/skill-hub/skills/skill-hub ~/.claude/skills/skill-hub` | `/skill-hub` or natural language |
| **Codex** | `ln -s ~/skill-hub/skills/skill-hub ~/.codex/skills/skill-hub` | `$skill-hub` or natural language |
| **Cursor / OpenCode / Generic** | `ln -s ~/skill-hub/skills/skill-hub ~/.agents/skills/skill-hub` | Natural language (e.g. "use skill-hub to ...") |
| **Antigravity (with auto-hooks)** | `git clone https://github.com/buffer121328/skill-hub ~/.gemini/config/plugins/skill-hub` | Auto-triggers when project has no skills; or natural language anytime |

### Auto-trigger vs. Manual trigger
- **Auto-trigger (Antigravity `SessionStart` hook)**: Activates **only when a project has no project-level skills** (no `.agents/skills/*/SKILL.md`). Projects that already have skills stay untouched with zero context cost.
- **Manual trigger (any agent, anytime)**: Mention `skill-hub` in chat (or `/skill-hub` in Claude Code, `$skill-hub` in Codex), or run `skill-hub ...` in your terminal.

### CLI
```bash
# 1. Organize local skills across ~/.agents, ~/.codex, ~/.claude, ~/.gemini, ~/.cursor
skill-hub audit                                         # read-only audit
skill-hub organize                                      # dry-run preview
skill-hub organize --apply --move-external --clean-broken-links --confirmed-by-user
skill-hub reindex                                       # rebuild ~/.agents/skills/README.md

# 2. Project onboarding & local recommendation
skill-hub recommend --project <root>                    # detect stack + uncovered gaps

# 3. Find community skills ranked by GitHub Stars (desc) & install
skill-hub find --project <root> --limit 10              # auto-search uncovered stack
skill-hub find nextjs prisma --limit 10                 # search by keywords
skill-hub install <owner/repo> --skill <skillId> --to both --project <root> --confirmed-by-user

# 4. Sync installed skills, incrementally re-check new stack & self-update
skill-hub update --project <root>                       # dry-run: local sync + new stack gaps
skill-hub update --project <root> --remote --apply --confirmed-by-user
skill-hub update --warehouse --remote --apply --confirmed-by-user
skill-hub self-update --check                           # check for skill-hub updates
skill-hub self-update                                   # git pull --ff-only in install dir

# 5. Inject, inspect, or safely remove project-level skills
skill-hub inject <skill|category...> --mode copy|symlink --confirmed-by-user --project <root>
skill-hub status --project <root>
skill-hub remove <skill...|all> --project <root>
```
- `copy` (default): independent copy with `.skill-hub-origin.json` metadata. `symlink`: stays synced with the warehouse.
- `remove` only deletes skills carrying `.skill-hub-origin.json` or symlinks; native project skills are never touched.
- `install --to both` (default) archives the skill into `~/.agents/skills/<category>/<skill>`, rebuilds `README.md`, and injects it into the project in one step.

### Warehouse layout
```
~/.agents/skills/
├── README.md                          # auto-generated index (`reindex`)
├── 01-frontend-ui/<skill>/SKILL.md
├── 02-code-review-dev/<skill>/SKILL.md
└── ...
```

### Safety
All mutating commands (`organize`, `update`) default to **dry-run**. In Antigravity, a `PreToolUse` hook also forces confirmation on any `inject`, `install`, `organize --apply`, or `update --apply` command lacking `--confirmed-by-user`.

---

## 中文

一个零外部依赖、**跨 Agent 通用**的技能管理工具（支持 **Claude Code、Codex、Antigravity、Cursor、OpenCode** 以及任何读取 `.agents/skills/` 的 AI 编码助手）：
1. **整理本机 Skills**：审计并归类散落在 `~/.agents`、`~/.codex`、`~/.claude`、`~/.gemini`、`~/.cursor` 中的技能到 `~/.agents/skills/` 分类仓库，自动重建 `README.md` 索引。
2. **项目级按需注入**：识别项目技术栈，经确认后只把需要的技能复制或软链进 `<项目>/.agents/skills/`。
3. **按 GitHub Stars 推荐安装的 `find-skills`**：当本机库存不足以覆盖当前项目技术栈时，聚合搜索 `skills.sh` 与 GitHub 社区技能，**严格按 GitHub Stars 从高到低**排序推荐，确认后一键归档入库并注入项目。
4. **主动更新与自更新（`update` / `self-update`）**：随时同步项目内已注入的技能副本（对比本机仓库或 GitHub 上游）、增量重检项目新加入的技术栈缺口，并支持一键 `self-update` 升级 `skill-hub` 自身。

### 安装（不局限任何单一 Agent）

需要 **Node.js 18+** 和 **`git`**。可选：登录 `gh` CLI 或设置 `GITHUB_TOKEN` 以获得更高的 GitHub API 速率上限。

#### 1) 通用 CLI 安装（任意 Agent / 终端可用）
```bash
# 直接从 GitHub 一行全局安装（也可用 `npx github:buffer121328/skill-hub --help` 免安装试用）
npm install -g github:buffer121328/skill-hub

# 或者克隆到本地（方便软链 SKILL.md 到各 Agent，并支持 `skill-hub self-update`）：
git clone https://github.com/buffer121328/skill-hub ~/skill-hub
cd ~/skill-hub && npm link
# 之后在任意目录直接运行：
skill-hub --help
```

#### 2) 接入你使用的 Agent（可同时接入多个）

| Agent | 接入方式 | 主动触发方式 |
| :-- | :-- | :-- |
| **Claude Code** | `ln -s ~/skill-hub/skills/skill-hub ~/.claude/skills/skill-hub` | 输入 `/skill-hub` 或自然语言提及 |
| **Codex** | `ln -s ~/skill-hub/skills/skill-hub ~/.codex/skills/skill-hub` | 输入 `$skill-hub` 或自然语言提及 |
| **Cursor / OpenCode / 其他** | `ln -s ~/skill-hub/skills/skill-hub ~/.agents/skills/skill-hub` | 对话中自然语言提及（如「用 skill-hub …」） |
| **Antigravity（含自动钩子）** | `git clone https://github.com/buffer121328/skill-hub ~/.gemini/config/plugins/skill-hub` | 项目无 skills 时自动触发；或随时自然语言提及 |

### 自动触发 vs 主动触发
- **自动触发（Antigravity `SessionStart` 钩子）**：**仅在项目没有任何项目级 skills 时触发**（不存在 `.agents/skills/*/SKILL.md`）。已有 skills 的项目完全静默，零上下文消耗。
- **主动触发（任意 Agent、随时可用）**：在对话里直接提到 `skill-hub`（Claude Code 可用 `/skill-hub`，Codex 可用 `$skill-hub`，Antigravity 直接自然语言说「用 skill-hub …」），或在终端直接运行 `skill-hub` 命令。

### 命令行
```bash
# 1. 整理本机分散的 Skills（覆盖 ~/.agents / ~/.codex / ~/.claude / ~/.gemini / ~/.cursor）
skill-hub audit                                         # 只读审计
skill-hub organize                                      # 默认 dry-run 预览整理计划
skill-hub organize --apply --move-external --clean-broken-links --confirmed-by-user
skill-hub reindex                                       # 重建 ~/.agents/skills/README.md

# 2. 项目初始化技术栈分析与本机覆盖度检查
skill-hub recommend --project <根目录>

# 3. Find-Skills：按 GitHub Stars 从高到低搜索并安装社区技能
skill-hub find --project <根目录> --limit 10             # 自动针对本机未覆盖的技术栈搜索
skill-hub find nextjs prisma --limit 10                 # 按关键词搜索
skill-hub install <owner/repo> --skill <skillId> --to both --project <根目录> --confirmed-by-user

# 4. 主动更新已装技能、增量补检新技术栈 & 工具自更新
skill-hub update --project <根目录>                      # 默认 dry-run：检查本地差异 + 增量技术栈缺口
skill-hub update --project <根目录> --remote --apply --confirmed-by-user
skill-hub update --warehouse --remote --apply --confirmed-by-user
skill-hub self-update --check                           # 检查 skill-hub 是否有新版本
skill-hub self-update                                   # 自动定位安装目录执行 git pull --ff-only

# 5. 注入、查看状态与安全移除项目级技能
skill-hub inject <技能或分类...> --mode copy|symlink --confirmed-by-user --project <根目录>
skill-hub status --project <根目录>
skill-hub remove <技能...|all> --project <根目录>
```
- `copy`（默认）：独立复制并写入 `.skill-hub-origin.json` 来源标记；`symlink`：软链接，与本机仓库同步。
- `remove` 只删除带 `.skill-hub-origin.json` 标记的技能或软链，**绝不删除项目原生技能**。
- `install --to both`（默认）会一步完成「归档进本机分类仓库 + 重建索引 + 注入当前项目」。

### 仓库结构
```
~/.agents/skills/
├── README.md                          # 自动生成的技能总索引（`reindex`）
├── 01-frontend-ui/<技能名>/SKILL.md
├── 02-code-review-dev/<技能名>/SKILL.md
└── ...
```

### 安全机制
`organize` 与 `update` 默认均为 **dry-run 预览**。在 Antigravity 中，`PreToolUse` 钩子还会拦截任何缺少 `--confirmed-by-user` 的 `inject`、`install`、`organize --apply`、`update --apply` 命令并强制确认。

## License
MIT
