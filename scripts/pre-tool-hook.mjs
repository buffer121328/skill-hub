#!/usr/bin/env node
import fs from 'node:fs';

function readStdinJson() {
  try {
    const raw = fs.readFileSync(0, 'utf8').trim();
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

const input = readStdinJson();
const toolName = input?.toolCall?.name || '';
const cmdLine = input?.toolCall?.args?.CommandLine || '';

const isSkillHubCmd = cmdLine.includes('skill-hub.mjs') || /\bskill-hub\b/.test(cmdLine);

if (toolName === 'run_command' && isSkillHubCmd) {
  const isInject = /\binject\b/.test(cmdLine);
  const isInstall = /\b(install|install-remote)\b/.test(cmdLine);
  const isOrganizeApply = /\borganize\b/.test(cmdLine) && /--apply\b/.test(cmdLine);
  const isUpdateApply = /\bupdate\b/.test(cmdLine) && /--apply\b/.test(cmdLine);

  if ((isInject || isInstall || isOrganizeApply || isUpdateApply) && !cmdLine.includes('--confirmed-by-user')) {
    let reason = 'Skill-Hub Hook：即将变更技能目录，请确认操作内容。';
    if (isInject) {
      reason = 'Skill-Hub Hook：即将向当前项目的 .agents/skills/ 注入技能，请确认选择的技能列表与注入方式。';
    } else if (isInstall) {
      reason = 'Skill-Hub Hook：即将从 GitHub 安装社区技能到本机仓库/当前项目，请确认仓库、技能与安装位置。';
    } else if (isOrganizeApply) {
      reason = 'Skill-Hub Hook：即将整理本机技能目录并重建仓库索引，请确认整理方案。';
    } else if (isUpdateApply) {
      reason = 'Skill-Hub Hook：即将同步更新已安装的技能副本，请确认更新列表。';
    }

    process.stdout.write(
      JSON.stringify({
        decision: 'force_ask',
        reason
      })
    );
    process.exit(0);
  }
}

process.stdout.write(JSON.stringify({ decision: 'allow' }));
