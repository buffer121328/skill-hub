---
name: skill-hub
description: >-
  Organize local skills across ~/.agents, ~/.codex, ~/.claude, ~/.gemini, and ~/.cursor
  into a categorized warehouse (~/.agents/skills/), scan a project's tech stack to
  recommend local skills, run star-ranked find-skills when local coverage is insufficient,
  and inject/install confirmed skills into <project>/.agents/skills/ after an ask_question modal.
---

# Skill-Hub：本机技能整理、项目按需注入与按 Stars 推荐安装的管家

## 核心能力与架构约定

1. **本机分类技能仓库（`~/.agents/skills/`）**：
   - 所有技能按功能归类存放在 `~/.agents/skills/<分类目录>/<技能名>/` 下，不把几十上百个技能全量塞入全局上下文。
   - **总索引文档**：`~/.agents/skills/README.md`（可由 `reindex` / `organize --apply` 自动生成和维护）。
2. **本机技能整理（`audit` / `organize` / `reindex`）**：
   - 自动扫描 `~/.agents/skills/`、`~/.codex/skills/`、`~/.claude/skills/`、`~/.gemini/skills/`、`~/.cursor/skills/`。
   - 发现顶层散落未归类技能、其他 Agent 目录中的独立技能、重复技能、失效软链以及过期的 `README.md` 索引。
   - `organize` 默认 **dry-run 预览**，必须经用户弹窗确认后才加 `--apply --confirmed-by-user` 执行。
3. **项目初始化 / 首次引导 + `find-skills`（按 GitHub Stars 排序）**：
   - 仅在项目没有项目级技能（`<project>/.agents/skills/` 为空或不存在）时自动触发引导。
   - 先分析项目技术栈并匹配本机仓库；当**本机仓库不足以覆盖项目技术栈**（`needsFindSkills: true`）或本机仓库为空时，自动调用 `find`（`find-skills`）检索社区技能（聚合 `skills.sh` 与 GitHub），**按 GitHub Stars 从高到低**排序推荐。
4. **强制弹窗确认（`ask_question` + `PreToolUse` Hook）**：
   - 任何写入/变更操作（`inject`、`install`、`organize --apply`）前，**必须先调用 `ask_question`（`is_multi_select: true`）弹窗让用户勾选确认**。
   - 未带 `--confirmed-by-user` 的变更命令会被 `PreToolUse` Hook 自动拦截并强制二次确认。

---

## 场景 A：项目初始化 / 首次引导（含 `find-skills` 按 Stars 推荐）

### 第一步：扫描项目技术栈与本机覆盖情况
```bash
HUB=~/.gemini/config/plugins/skill-hub/skills/skill-hub/scripts/skill-hub.mjs
node $HUB recommend --project "<project_root>"
```
查看返回的：
- `recommendedGroups`：本机仓库可直接注入的候选技能；
- `uncoveredStack` 与 `needsFindSkills`：本机仓库未能覆盖的技术栈。

### 第二步：当本机不足以覆盖时，运行 `find-skills`（按 Stars 降序）
如果 `needsFindSkills` 为 `true`，或用户明确要求搜索新技能，运行：
```bash
# 自动根据项目未覆盖的技术栈搜索（按 GitHub Stars 降序）
node $HUB find --project "<project_root>" --limit 10

# 或按自定义关键词搜索
node $HUB find nextjs prisma playwright --limit 10
```
输出严格按 `stars` 从高到低排列，并标注 `repo`、`skillId`、`stars`、`installs`、`description` 与 `alreadyInWarehouse`。

### 第三步：弹窗让用户勾选确认（必做）
调用 `ask_question`：
- **问题 1（多选 `is_multi_select: true`）**：列出推荐技能供勾选：
  - 本机可直接注入的技能（注明分类与简介）；
  - 若运行了 `find-skills`，按 **★ Stars 从高到低** 列出高星社区技能（清晰标注 `★<stars> · <owner/repo> · <skillId>` 与简介）。
- **问题 2（单选 `is_multi_select: false`）**：询问注入方式：
  - `(Recommended) 直接复制到项目的 .agents/skills/（copy，独立文件）`
  - `创建软链接到项目的 .agents/skills/（symlink，与本机仓库同步）`

### 第四步：执行注入 / 安装
- 注入本机已有技能：
  ```bash
  node $HUB inject <skill_or_category...> --mode copy --confirmed-by-user --project "<project_root>"
  ```
- 安装用户勾选的高星社区技能（默认 `--to both`：先归档入本机仓库并重建索引，再注入当前项目）：
  ```bash
  node $HUB install <owner/repo> --skill <skillId> --to both --mode copy --confirmed-by-user --project "<project_root>"
  ```

---

## 场景 B：整理本机 Skills（`audit` / `organize` / `reindex`）

### 第一步：审计本机全部技能目录（只读）
```bash
HUB=~/.gemini/config/plugins/skill-hub/skills/skill-hub/scripts/skill-hub.mjs
node $HUB audit
```
向用户汇报：
- `~/.agents/skills/` 顶层散落的未归类技能及建议分类；
- `~/.codex` / `~/.claude` / `~/.gemini` / `~/.cursor` 中的独立技能与重复项；
- 失效软链（Broken symlinks）数量与路径；
- `README.md` 索引是否过期。

### 第二步：生成整理预览（Dry-run）并弹窗确认
```bash
# 默认 dry-run，不修改任何文件
node $HUB organize [--move-external] [--clean-broken-links] [--map <skill>=<category>]
```
调用 `ask_question` 让用户确认：
1. 是否归类顶层散落技能（以及分类名称是否调整）；
2. 是否把外部 Agent 目录的独立技能导入本机仓库（复制，不破坏原目录）；
3. 是否清理失效软链。

### 第三步：用户确认后执行整理并自动重建索引
```bash
node $HUB organize --apply [--move-external] [--clean-broken-links] [--map <skill>=<category>] --confirmed-by-user
```
> 若仅需手动刷新 `~/.agents/skills/README.md`，可运行 `node $HUB reindex`。

---

## 场景 C：查看项目状态或移除已注入技能（`status` / `remove`）
```bash
node $HUB status --project "<project_root>"
node $HUB remove <skill_name...|all> --project "<project_root>"
```
> `remove` 仅移除带 `.skill-hub-origin.json` 标记的复制技能或软链接技能，**绝不删除项目原生技能**。
