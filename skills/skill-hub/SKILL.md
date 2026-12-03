---
name: skill-hub
description: >-
  Agent-agnostic skill manager: organize local skills across ~/.agents, ~/.codex,
  ~/.claude, ~/.gemini, and ~/.cursor into a categorized warehouse (~/.agents/skills/),
  detect project tech stack to inject needed skills, run star-ranked find-skills when
  local coverage is insufficient, sync/update installed skills with incremental stack
  re-checks, and self-update skill-hub.
---

# Skill-Hub：跨 Agent 本机技能整理、按需注入、按 Stars 搜装与增量更新管家

> **脚本定位（跨 Agent 通用）**：优先使用全局命令 `skill-hub`（通过 `npm link` 安装）；若未链接全局命令，直接执行本技能目录相对路径下的 `node ./scripts/skill-hub.mjs`（不绑定任何特定 Agent 目录）。

## 核心能力与架构约定

1. **本机分类技能仓库（`~/.agents/skills/`）**：
   - 所有技能按功能归类在 `~/.agents/skills/<分类目录>/<技能名>/` 下，避免把几十上百个技能全量塞入全局上下文。
   - 总索引文档：`~/.agents/skills/README.md`（由 `reindex` / `organize --apply` 自动维护）。
2. **整理本机 Skills（`audit` / `organize` / `reindex`）**：
   - 扫描 `~/.agents/skills/`、`~/.codex/skills/`、`~/.claude/skills/`、`~/.gemini/skills/`、`~/.cursor/skills/`。
   - 默认 dry-run 预览，经用户确认后带 `--apply --confirmed-by-user` 执行。
3. **项目初始化 / 首次引导 + `find-skills`（按 GitHub Stars 降序）**：
   - 分析项目技术栈并匹配本机仓库；若本机覆盖不足（`needsFindSkills: true`），自动调用 `find` 检索 `skills.sh` + GitHub 社区技能，严格按 **GitHub Stars 从高到低** 排序推荐。
4. **主动更新与增量补检（`update` / `self-update`）**：
   - 即使项目已经有了项目级技能，随时可主动调用 `update --project "<project_root>"`：
     - 检查项目里 `copy` 注入的技能是否落后于本机仓库（加 `--remote` 还会检查 GitHub 上游更新）；
     - 同步重扫项目技术栈，发现后来新增的未覆盖依赖并推荐本机/高星社区技能；
   - `self-update` 会自动定位当前 `skill-hub` 安装目录执行 `git pull --ff-only`（跨 Agent 通用，不写死路径）。
5. **交互确认门禁**：
   - 任何写入操作（`inject`、`install`、`organize --apply`、`update --apply`）前，**必须先向用户弹窗/明确确认**（支持 `ask_question` 时使用多选弹窗），确认后再带 `--confirmed-by-user` 执行。

---

## 场景 A：项目初始化 / 首次引导（含 `find-skills` 按 Stars 推荐）

1. **扫描项目技术栈与本机覆盖度**：
   ```bash
   node <skill-hub-dir>/scripts/skill-hub.mjs recommend --project "<project_root>"
   ```
2. **本机覆盖不足时，运行 `find-skills`（按 Stars 降序）**：
   ```bash
   node <skill-hub-dir>/scripts/skill-hub.mjs find --project "<project_root>" --limit 10
   # 或指定关键词
   node <skill-hub-dir>/scripts/skill-hub.mjs find nextjs prisma --limit 10
   ```
3. **向用户展示候选并确认**（展示本机推荐 + 按 `★Stars` 从高到低排列的社区候选，及 `copy`/`symlink` 模式）。
4. **执行注入 / 安装**：
   ```bash
   # 注入本机技能
   node <skill-hub-dir>/scripts/skill-hub.mjs inject <skill_or_category...> --mode copy --confirmed-by-user --project "<project_root>"
   # 安装高星社区技能（默认 --to both：归档入仓库 + 重建索引 + 注入项目）
   node <skill-hub-dir>/scripts/skill-hub.mjs install <owner/repo> --skill <skillId> --to both --mode copy --confirmed-by-user --project "<project_root>"
   ```

---

## 场景 B：主动更新已装技能 & 增量补检项目新技术栈（`update` / `self-update`）

1. **检查更新（默认 dry-run，不写文件）**：
   ```bash
   # 仅检查本机仓库差异 + 增量补检项目新技术栈
   node <skill-hub-dir>/scripts/skill-hub.mjs update --project "<project_root>"

   # 同时检查 GitHub 远程上游更新（可加 --warehouse 一并检查仓库内远程技能）
   node <skill-hub-dir>/scripts/skill-hub.mjs update --project "<project_root>" --remote
   ```
2. **向用户展示待更新副本 + 新发现的技术栈缺口**；若有 `uncoveredStack`，按场景 A 运行 `find` 给出高星候选。
3. **用户确认后应用更新**：
   ```bash
   node <skill-hub-dir>/scripts/skill-hub.mjs update --project "<project_root>" [--remote] --apply --confirmed-by-user
   ```
4. **更新 `skill-hub` 工具自身**：
   ```bash
   node <skill-hub-dir>/scripts/skill-hub.mjs self-update --check
   node <skill-hub-dir>/scripts/skill-hub.mjs self-update
   ```

---

## 场景 C：整理本机 Skills（`audit` / `organize` / `reindex`）

```bash
node <skill-hub-dir>/scripts/skill-hub.mjs audit
node <skill-hub-dir>/scripts/skill-hub.mjs organize [--move-external] [--clean-broken-links] [--map <skill>=<cat>]
# 用户确认后再加 --apply --confirmed-by-user
node <skill-hub-dir>/scripts/skill-hub.mjs organize --apply [--move-external] [--clean-broken-links] --confirmed-by-user
```

---

## 场景 D：查看状态与安全移除（`status` / `remove`）

```bash
node <skill-hub-dir>/scripts/skill-hub.mjs status --project "<project_root>"
node <skill-hub-dir>/scripts/skill-hub.mjs remove <skill_name...|all> --project "<project_root>"
```
> `remove` 仅移除带 `.skill-hub-origin.json` 标记的复制技能或软链技能，**绝不删除项目原生技能**。
