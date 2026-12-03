import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

export const HOME = os.homedir();
export const WAREHOUSE_DIR = process.env.SKILL_HUB_WAREHOUSE
  ? path.resolve(process.env.SKILL_HUB_WAREHOUSE)
  : path.join(HOME, '.agents', 'skills');
export const README_PATH = path.join(WAREHOUSE_DIR, 'README.md');
export const ORIGIN_MARKER = '.skill-hub-origin.json';

export const DEFAULT_EXTERNAL_SKILL_DIRS =
  process.env.SKILL_HUB_EXTERNAL_DIRS !== undefined
    ? process.env.SKILL_HUB_EXTERNAL_DIRS.split(path.delimiter)
        .filter(Boolean)
        .map((dir) => ({ agent: path.basename(path.dirname(dir)) || 'external', dir: path.resolve(dir) }))
    : [
        { agent: 'codex', dir: path.join(HOME, '.codex', 'skills') },
        { agent: 'claude', dir: path.join(HOME, '.claude', 'skills') },
        { agent: 'gemini', dir: path.join(HOME, '.gemini', 'skills') },
        { agent: 'cursor', dir: path.join(HOME, '.cursor', 'skills') }
      ];

const BUILTIN_CATEGORY_RULES = [
  {
    category: '01-frontend-ui',
    title: '前端与 UI 视觉设计 (Frontend & UI Design)',
    keywords: ['react', 'vue', 'next', 'nuxt', 'tailwind', 'css', 'ui', 'ux', 'frontend', 'design', 'figma', 'svelte', 'html', 'animation', 'impeccable', 'playground']
  },
  {
    category: '02-code-review-dev',
    title: '代码研发、审查与重构 (Code Dev, Review & Refactoring)',
    keywords: ['review', 'refactor', 'commit', 'pr', 'git', 'architect', 'debug', 'test', 'lint', 'simplifier', 'typescript', 'python', 'golang', 'rust', 'java', 'feature-dev']
  },
  {
    category: '03-security-modernization',
    title: '安全审计与代码现代化 (Security & Modernization)',
    keywords: ['security', 'audit', 'vuln', 'cve', 'owasp', 'auth', 'pentest', 'patch', 'modernization', 'migrate']
  },
  {
    category: '04-docs-slides-research',
    title: '文档、架构图、幻灯片与深度调研 (Docs, Diagrams, Slides & Research)',
    keywords: ['doc', 'markdown', 'mermaid', 'slide', 'ppt', 'pdf', 'docx', 'research', 'writer', 'diagram', 'chart', 'summary', 'blog', 'article']
  },
  {
    category: '05-agent-engineering',
    title: 'Agent 研发工作流、自动化与扩展开发 (Agent Workflows, QA & Extensions)',
    keywords: ['agent', 'mcp', 'skill', 'plugin', 'hook', 'prompt', 'workflow', 'browser', 'playwright', 'puppeteer', 'selenium', 'emulator', 'automation', 'cli', 'devops', 'docker', 'k8s']
  },
  {
    category: '06-career-resume',
    title: '求职与简历定制 (Career & Resume)',
    keywords: ['resume', 'cv', 'career', 'interview', 'job', 'jd']
  },
  {
    category: '07-data-ai-ml',
    title: '数据、AI 与模型工程 (Data, AI & ML)',
    keywords: ['rag', 'llm', 'embedding', 'vector', 'sql', 'database', 'postgres', 'prisma', 'pytorch', 'langchain', 'langgraph', 'ml', 'data']
  },
  {
    category: '08-game-multimedia',
    title: '游戏、音视频与多媒体 (Game, Audio & Media)',
    keywords: ['game', 'cocos', 'phaser', 'unity', 'godot', 'three', 'webgl', '3d', 'audio', 'video', 'narrative', 'remotion']
  }
];

export function parseFrontmatter(mdPath) {
  if (!fs.existsSync(mdPath)) return { name: '', description: '' };
  const text = fs.readFileSync(mdPath, 'utf8');
  let name = '';
  let description = '';

  const fmMatch = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  const block = fmMatch ? fmMatch[1] : text.slice(0, 1500);

  const nameMatch = block.match(/^name:\s*['"]?([^\r\n'"]+)['"]?/m);
  if (nameMatch) name = nameMatch[1].trim();

  const descMatch = block.match(/description:\s*>?-?\s*\r?\n?([\s\S]*?)(?:\r?\n[a-zA-Z0-9_-]+:|\r?\n---|$)/);
  if (descMatch) {
    description = descMatch[1]
      .replace(/\r?\n\s+/g, ' ')
      .replace(/^['"]|['"]$/g, '')
      .trim()
      .slice(0, 200);
  }

  return { name, description };
}

export function parseFrontmatterDesc(mdPath) {
  return parseFrontmatter(mdPath).description;
}

function safeLstat(targetPath) {
  try {
    return fs.lstatSync(targetPath);
  } catch {
    return null;
  }
}

function isBrokenSymlink(targetPath) {
  const lst = safeLstat(targetPath);
  if (!lst || !lst.isSymbolicLink()) return false;
  return !fs.existsSync(targetPath);
}

export function scanWarehouse(warehouseDir = WAREHOUSE_DIR) {
  const categories = [];
  const skillMap = new Map();
  const looseSkills = [];
  const brokenLinks = [];

  if (!fs.existsSync(warehouseDir)) {
    return { warehouseDir, categories, skillMap, looseSkills, brokenLinks };
  }

  for (const entryName of fs.readdirSync(warehouseDir).sort()) {
    if (entryName.startsWith('.')) continue;
    const entryPath = path.join(warehouseDir, entryName);
    const lst = safeLstat(entryPath);
    if (!lst) continue;

    if (lst.isSymbolicLink() && !fs.existsSync(entryPath)) {
      brokenLinks.push({
        location: 'warehouse',
        name: entryName,
        path: entryPath,
        target: fs.readlinkSync(entryPath)
      });
      continue;
    }

    let st;
    try {
      st = fs.statSync(entryPath);
    } catch {
      continue;
    }
    if (!st.isDirectory()) continue;

    // Top-level directory containing SKILL.md directly -> loose (uncategorized) skill
    const directMd = path.join(entryPath, 'SKILL.md');
    if (fs.existsSync(directMd)) {
      const desc = parseFrontmatterDesc(directMd);
      const item = {
        name: entryName,
        category: null,
        relativePath: entryName,
        sourcePath: entryPath,
        isSymlink: lst.isSymbolicLink(),
        description: desc
      };
      looseSkills.push(item);
      if (!skillMap.has(entryName)) {
        skillMap.set(entryName, item);
      }
      continue;
    }

    // Category directory containing <skill>/SKILL.md
    const skills = [];
    for (const sName of fs.readdirSync(entryPath).sort()) {
      if (sName.startsWith('.')) continue;
      const sPath = path.join(entryPath, sName);
      if (isBrokenSymlink(sPath)) {
        brokenLinks.push({
          location: `warehouse/${entryName}`,
          name: sName,
          path: sPath,
          target: fs.readlinkSync(sPath)
        });
        continue;
      }
      const mdPath = path.join(sPath, 'SKILL.md');
      if (fs.existsSync(mdPath)) {
        const desc = parseFrontmatterDesc(mdPath);
        const item = {
          name: sName,
          category: entryName,
          relativePath: `${entryName}/${sName}`,
          sourcePath: sPath,
          description: desc
        };
        skills.push(item);
        skillMap.set(sName, item);
      }
    }
    if (skills.length > 0) {
      categories.push({ category: entryName, count: skills.length, skills });
    }
  }

  return { warehouseDir, categories, skillMap, looseSkills, brokenLinks };
}

export function suggestCategoryForSkill(skillName, description = '', existingCategories = [], peerNames = []) {
  const lowerName = skillName.toLowerCase();
  const hay = `${lowerName} ${description.toLowerCase()}`;

  // 1. Check if 3+ loose/peer skills share the same prefix (e.g., dingtalk-*)
  const prefixMatch = lowerName.match(/^([a-z0-9]{3,})[-_]/);
  if (prefixMatch) {
    const prefix = prefixMatch[1];
    const existingByPrefix = existingCategories.find((c) => c.toLowerCase().includes(prefix));
    if (existingByPrefix) return existingByPrefix;

    const samePrefixCount = peerNames.filter((n) => n.toLowerCase().startsWith(`${prefix}-`) || n.toLowerCase().startsWith(`${prefix}_`)).length;
    if (samePrefixCount >= 3) {
      return `ext-${prefix}`;
    }
  }

  // 2. Match existing category names by token overlap
  for (const cat of existingCategories) {
    const tokens = cat
      .toLowerCase()
      .replace(/^\d+[-_]?/, '')
      .split(/[-_]+/)
      .filter((t) => t.length >= 3);
    if (tokens.some((t) => lowerName.includes(t))) {
      return cat;
    }
  }

  // 3. Score against builtin keyword rules
  let bestRule = null;
  let bestScore = 0;
  for (const rule of BUILTIN_CATEGORY_RULES) {
    let score = 0;
    for (const kw of rule.keywords) {
      if (lowerName.includes(kw)) score += 3;
      else if (hay.includes(kw)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      bestRule = rule;
    }
  }

  if (bestRule && bestScore >= 2) {
    // Prefer an existing category with similar stem if present
    const stem = bestRule.category.replace(/^\d+-/, '').split('-')[0];
    const matchedExisting = existingCategories.find((c) => c.toLowerCase().includes(stem));
    return matchedExisting || bestRule.category;
  }

  return '99-misc';
}

export function auditLocalSkills({ warehouseDir = WAREHOUSE_DIR, externalDirs = DEFAULT_EXTERNAL_SKILL_DIRS } = {}) {
  const { categories, skillMap, looseSkills, brokenLinks } = scanWarehouse(warehouseDir);
  const existingCatNames = categories.map((c) => c.category);
  const allLooseNames = looseSkills.map((s) => s.name);

  const looseWithSuggestions = looseSkills.map((s) => ({
    ...s,
    suggestedCategory: suggestCategoryForSkill(s.name, s.description, existingCatNames, allLooseNames)
  }));

  const externalUnique = [];
  const duplicates = [];
  const externalSymlinks = [];
  const allBrokenLinks = [...brokenLinks];

  for (const { agent, dir } of externalDirs) {
    if (!fs.existsSync(dir)) continue;
    if (path.resolve(dir) === path.resolve(warehouseDir)) continue;

    for (const entry of fs.readdirSync(dir).sort()) {
      if (entry.startsWith('.')) continue;
      const full = path.join(dir, entry);
      const lst = safeLstat(full);
      if (!lst) continue;

      if (lst.isSymbolicLink()) {
        const target = fs.readlinkSync(full);
        if (!fs.existsSync(full)) {
          allBrokenLinks.push({ location: agent, name: entry, path: full, target });
        } else {
          externalSymlinks.push({ agent, name: entry, path: full, target });
        }
        continue;
      }

      if (!lst.isDirectory()) continue;
      const mdPath = path.join(full, 'SKILL.md');
      if (!fs.existsSync(mdPath)) continue;

      const desc = parseFrontmatterDesc(mdPath);
      if (skillMap.has(entry)) {
        duplicates.push({
          name: entry,
          externalAgent: agent,
          externalPath: full,
          warehousePath: skillMap.get(entry).sourcePath,
          warehouseCategory: skillMap.get(entry).category
        });
      } else {
        externalUnique.push({
          agent,
          name: entry,
          path: full,
          description: desc,
          suggestedCategory: suggestCategoryForSkill(entry, desc, existingCatNames, [])
        });
      }
    }
  }

  const readmePath = path.join(warehouseDir, 'README.md');
  const readmeExists = fs.existsSync(readmePath);
  let indexOutOfSync = !readmeExists;
  if (readmeExists) {
    const readmeText = fs.readFileSync(readmePath, 'utf8');
    for (const cat of categories) {
      if (!readmeText.includes(cat.category)) {
        indexOutOfSync = true;
        break;
      }
      for (const s of cat.skills) {
        if (!readmeText.includes(`\`${s.name}\``)) {
          indexOutOfSync = true;
          break;
        }
      }
      if (indexOutOfSync) break;
    }
  }

  const needsOrganization =
    looseWithSuggestions.length > 0 ||
    externalUnique.length > 0 ||
    allBrokenLinks.length > 0 ||
    indexOutOfSync;

  return {
    warehouseDir,
    readmePath,
    readmeExists,
    indexOutOfSync,
    needsOrganization,
    summary: {
      categorizedCategories: categories.length,
      categorizedSkills: categories.reduce((acc, c) => acc + c.count, 0),
      looseSkillsInWarehouse: looseWithSuggestions.length,
      externalUniqueSkills: externalUnique.length,
      duplicateSkills: duplicates.length,
      brokenSymlinks: allBrokenLinks.length
    },
    looseSkills: looseWithSuggestions,
    externalUnique,
    duplicates,
    brokenLinks: allBrokenLinks
  };
}

export function rebuildWarehouseIndex(warehouseDir = WAREHOUSE_DIR) {
  fs.mkdirSync(warehouseDir, { recursive: true });
  const { categories, looseSkills } = scanWarehouse(warehouseDir);
  const totalSkills = categories.reduce((acc, c) => acc + c.count, 0);

  const ruleTitleMap = new Map(BUILTIN_CATEGORY_RULES.map((r) => [r.category, r.title]));

  const lines = [
    '# 全局技能仓库索引 (`~/.agents/skills/`)',
    '',
    '本目录是跨项目的**本地技能分类仓库**。所有技能按功能归类在二级子目录（`~/.agents/skills/<分类目录>/<技能名>/`）中，避免全量塞入全局上下文，由 **skill-hub** 按需扫描、弹窗确认后注入到具体项目的 `<project>/.agents/skills/` 目录。',
    '',
    `> 共收录 **${categories.length}** 个分类、**${totalSkills}** 个已归类技能${looseSkills.length > 0 ? `（另有 ${looseSkills.length} 个未归类顶层技能）` : ''}。由 \`skill-hub reindex\` 自动生成。`,
    '',
    '## 分类总览',
    '',
    '| 分类目录 | 说明 | 技能数 |',
    '| --- | --- | ---: |'
  ];

  for (const cat of categories) {
    const label = ruleTitleMap.get(cat.category) || cat.category;
    lines.push(`| \`${cat.category}\` | ${label} | ${cat.count} |`);
  }

  lines.push('', '---', '', '## 详细技能索引', '');

  for (const cat of categories) {
    const label = ruleTitleMap.get(cat.category) || cat.category;
    lines.push(`### \`${cat.category}\` · ${label}`, '');
    lines.push('| 技能名 | 相对路径 | 功能简述 |');
    lines.push('| --- | --- | --- |');
    for (const s of cat.skills) {
      const safeDesc = (s.description || '—').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
      lines.push(`| \`${s.name}\` | \`${s.relativePath}\` | ${safeDesc} |`);
    }
    lines.push('');
  }

  const readmePath = path.join(warehouseDir, 'README.md');
  fs.writeFileSync(readmePath, lines.join('\n'));
  return {
    readmePath,
    categories: categories.length,
    totalSkills,
    looseSkills: looseSkills.length
  };
}

export function organizeLocalSkills({
  warehouseDir = WAREHOUSE_DIR,
  externalDirs = DEFAULT_EXTERNAL_SKILL_DIRS,
  apply = false,
  moveExternal = false,
  cleanBrokenLinks = false,
  categoryOverrides = {},
  onlySkills = null
} = {}) {
  const audit = auditLocalSkills({ warehouseDir, externalDirs });
  const allowSet = onlySkills && onlySkills.length > 0 ? new Set(onlySkills) : null;

  const actions = [];

  for (const item of audit.looseSkills) {
    if (allowSet && !allowSet.has(item.name)) continue;
    const targetCategory = categoryOverrides[item.name] || item.suggestedCategory;
    const destPath = path.join(warehouseDir, targetCategory, item.name);
    actions.push({
      type: 'categorize-loose',
      name: item.name,
      from: item.sourcePath,
      to: destPath,
      category: targetCategory
    });
  }

  if (moveExternal) {
    for (const item of audit.externalUnique) {
      if (allowSet && !allowSet.has(item.name)) continue;
      const targetCategory = categoryOverrides[item.name] || item.suggestedCategory;
      const destPath = path.join(warehouseDir, targetCategory, item.name);
      actions.push({
        type: 'import-external',
        agent: item.agent,
        name: item.name,
        from: item.path,
        to: destPath,
        category: targetCategory
      });
    }
  }

  if (cleanBrokenLinks) {
    for (const link of audit.brokenLinks) {
      const isWarehouseLink = link.location === 'warehouse' || link.location.startsWith('warehouse/');
      if (!isWarehouseLink && !moveExternal) continue;
      actions.push({
        type: 'remove-broken-symlink',
        location: link.location,
        name: link.name,
        path: link.path,
        target: link.target
      });
    }
  }

  if (!apply) {
    return {
      dryRun: true,
      warehouseDir,
      summary: audit.summary,
      plannedActions: actions,
      willRebuildIndex: actions.length > 0 || audit.indexOutOfSync,
      note: 'Dry-run preview only. Re-run with --apply --confirmed-by-user after user confirmation to execute.'
    };
  }

  const executed = [];
  const skipped = [];

  for (const act of actions) {
    if (act.type === 'categorize-loose') {
      if (fs.existsSync(act.to)) {
        skipped.push({ ...act, reason: '目标分类目录已存在同名技能，已跳过避免覆盖' });
        continue;
      }
      fs.mkdirSync(path.dirname(act.to), { recursive: true });
      fs.renameSync(act.from, act.to);
      executed.push(act);
    } else if (act.type === 'import-external') {
      if (fs.existsSync(act.to)) {
        skipped.push({ ...act, reason: '仓库目标分类已存在同名技能，已跳过' });
        continue;
      }
      fs.mkdirSync(path.dirname(act.to), { recursive: true });
      // Copy into warehouse (non-destructive to external agent dir)
      fs.cpSync(act.from, act.to, { recursive: true, dereference: true });
      executed.push(act);
    } else if (act.type === 'remove-broken-symlink') {
      if (isBrokenSymlink(act.path)) {
        fs.unlinkSync(act.path);
        executed.push(act);
      } else {
        skipped.push({ ...act, reason: '目标不再是失效软链，已跳过' });
      }
    }
  }

  const indexResult = rebuildWarehouseIndex(warehouseDir);

  return {
    dryRun: false,
    warehouseDir,
    executed,
    skipped,
    indexResult
  };
}
