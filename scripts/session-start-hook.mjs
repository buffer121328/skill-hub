#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import {
  WAREHOUSE_DIR,
  README_PATH,
  auditLocalSkills
} from '../skills/skill-hub/scripts/lib/warehouse.mjs';
import {
  getProjectStatus,
  recommendForProject
} from '../skills/skill-hub/scripts/lib/project.mjs';

function readStdinJson() {
  try {
    const raw = fs.readFileSync(0, 'utf8').trim();
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

const input = readStdinJson();
const workspacePaths = Array.isArray(input.workspacePaths) ? input.workspacePaths : [];
const workspaceRoot = workspacePaths[0] || '';

if (!workspaceRoot || !fs.existsSync(workspaceRoot)) {
  process.stdout.write(JSON.stringify({}));
  process.exit(0);
}

const status = getProjectStatus(workspaceRoot, WAREHOUSE_DIR);
const installedCount = status.nativeSkills.length + status.injectedSkills.length;

// Trigger condition: ONLY activate when the project has NO project-level skills.
if (installedCount > 0) {
  process.stdout.write(JSON.stringify({}));
  process.exit(0);
}

const audit = auditLocalSkills({ warehouseDir: WAREHOUSE_DIR });
const rec = recommendForProject(workspaceRoot, WAREHOUSE_DIR);

const lines = [
  `[Skill-Hub Hook] 当前项目 (${path.basename(workspaceRoot)}) 尚无项目级技能（.agents/skills/ 为空或不存在）。`
];

if (audit.readmeExists) {
  lines.push(
    `本机技能仓库位于 ${WAREHOUSE_DIR}（索引：${README_PATH}，已归类 ${audit.summary.categorizedCategories} 类 / ${audit.summary.categorizedSkills} 个技能）。`
  );
} else {
  lines.push(
    `本机技能仓库 ${WAREHOUSE_DIR} 尚未初始化索引（README.md 不存在）。可先运行 \`skill-hub.mjs audit\` / \`organize\` 整理本机散落技能，或通过 \`find\` 从社区按 Stars 安装。`
  );
}

if (audit.needsOrganization) {
  const issues = [];
  if (audit.summary.looseSkillsInWarehouse > 0) {
    issues.push(`${audit.summary.looseSkillsInWarehouse} 个顶层未归类技能`);
  }
  if (audit.summary.externalUniqueSkills > 0) {
    issues.push(`${audit.summary.externalUniqueSkills} 个其他 Agent 目录独立技能`);
  }
  if (audit.summary.brokenSymlinks > 0) {
    issues.push(`${audit.summary.brokenSymlinks} 个失效软链`);
  }
  if (audit.indexOutOfSync) {
    issues.push(`索引 README.md 需更新`);
  }
  if (issues.length > 0) {
    lines.push(
      `[本机技能整理提示] 检测到本机技能待整理：${issues.join('、')}。如用户希望整理，可运行 \`skill-hub.mjs audit\` 与 \`organize\`（预览后经弹窗确认再 \`--apply\`）。`
    );
  }
}

if (rec.detectedStack.length > 0) {
  lines.push(
    `检测到项目技术栈：${rec.detectedStack.map((s) => s.label).join('、')}。`
  );
}

if (rec.recommendedGroups.length > 0) {
  const localSummary = rec.recommendedGroups
    .map((g) => `${g.label}: ${g.skills.slice(0, 4).map((s) => s.name).join(', ')}`)
    .join('；');
  lines.push(`本机仓库可按需注入的推荐技能：${localSummary}。`);
}

if (rec.needsFindSkills) {
  const uncoveredText =
    rec.uncoveredStack.length > 0
      ? `本机仓库尚未覆盖以下技术栈：${rec.uncoveredStack.map((u) => u.label).join('、')}`
      : '本机仓库尚不足以完整覆盖当前项目';
  const queryHint =
    rec.suggestedFindQueries.length > 0
      ? `（建议检索词：${rec.suggestedFindQueries.join(', ')}）`
      : '';
  lines.push(
    `[Find-Skills 首次引导] ${uncoveredText}${queryHint}。请运行 \`skill-hub.mjs find --project "${workspaceRoot}"\` 搜索社区技能，并**按 GitHub Stars 从高到低**向用户推荐安装。`
  );
}

lines.push(
  `执行规则：项目初始化或首次配置技能时，必须先调用 \`ask_question\`（is_multi_select: true）弹窗让用户勾选确认要注入的本机技能、要安装的高星社区技能（需展示 Stars 数与仓库名）以及注入方式（copy / symlink），用户确认后再执行 \`inject\` / \`install\` / \`organize --apply\`（并带上 \`--confirmed-by-user\`）。`
);

process.stdout.write(
  JSON.stringify({
    injectSteps: [
      {
        systemMessage: {
          systemMessage: lines.join('\n')
        }
      }
    ]
  })
);
