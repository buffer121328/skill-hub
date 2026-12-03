import fs from 'node:fs';
import path from 'node:path';
import {
  WAREHOUSE_DIR,
  ORIGIN_MARKER,
  scanWarehouse
} from './warehouse.mjs';

function readJsonSafe(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function readTextSafe(filePath) {
  try {
    return fs.readFileSync(filePath, 'utf8');
  } catch {
    return '';
  }
}

/**
 * Inspect project files to infer tech stack & workflow signals.
 * Each signal carries keywords used to match local warehouse skills
 * and a clean query string used by find-skills if local coverage is missing.
 */
export function detectProjectStack(projectRoot) {
  const signals = [];
  const seen = new Set();

  const addSignal = (id, label, reason, matchKeywords, findQuery) => {
    if (seen.has(id)) return;
    seen.add(id);
    signals.push({ id, label, reason, matchKeywords, findQuery });
  };

  const exists = (rel) => fs.existsSync(path.join(projectRoot, rel));

  // Node / JS / TS ecosystem
  const pkgPath = path.join(projectRoot, 'package.json');
  if (fs.existsSync(pkgPath)) {
    const pkg = readJsonSafe(pkgPath) || {};
    const deps = {
      ...(pkg.dependencies || {}),
      ...(pkg.devDependencies || {}),
      ...(pkg.peerDependencies || {})
    };
    const depNames = Object.keys(deps);
    const hasDep = (re) => depNames.some((d) => re.test(d));

    if (hasDep(/^next$/)) {
      addSignal('nextjs', 'Next.js', '检测到 package.json 依赖 next', ['nextjs', 'next.js', 'next', 'react'], 'nextjs');
    }
    if (hasDep(/^react$/)) {
      addSignal('react', 'React', '检测到 package.json 依赖 react', ['react', 'frontend-design', 'ui-ux', 'impeccable'], 'react');
    }
    if (hasDep(/^vue$|^nuxt$/)) {
      addSignal('vue', 'Vue / Nuxt', '检测到 package.json 依赖 vue/nuxt', ['vue', 'nuxt', 'frontend-design', 'ui-ux'], 'vue');
    }
    if (hasDep(/^tailwindcss$/)) {
      addSignal('tailwind', 'Tailwind CSS', '检测到 package.json 依赖 tailwindcss', ['tailwind', 'css', 'ui-ux', 'frontend-design'], 'tailwindcss');
    }
    if (hasDep(/^typescript$/)) {
      addSignal('typescript', 'TypeScript', '检测到 package.json 依赖 typescript', ['typescript', 'type-design'], 'typescript');
    }
    if (hasDep(/^prisma$|^@prisma\/client$|^drizzle-orm$/)) {
      addSignal('orm-db', 'Prisma / Drizzle DB', '检测到数据库 ORM 依赖', ['prisma', 'drizzle', 'postgres', 'sql', 'database'], hasDep(/prisma/) ? 'prisma' : 'drizzle');
    }
    if (hasDep(/^@playwright\/test$|^playwright$|^vitest$|^jest$/)) {
      addSignal('testing', 'Automated Testing', '检测到测试框架依赖（Playwright/Vitest/Jest）', ['playwright', 'vitest', 'jest', 'test', 'qa'], hasDep(/playwright/) ? 'playwright' : 'testing');
    }
    if (hasDep(/^electron$/)) {
      addSignal('electron', 'Electron', '检测到 package.json 依赖 electron', ['electron', 'desktop'], 'electron');
    }
    if (hasDep(/^three$|^phaser$/)) {
      const isPhaser = hasDep(/^phaser$/);
      addSignal(
        isPhaser ? 'phaser' : 'threejs',
        isPhaser ? 'Phaser' : 'Three.js',
        `检测到图形/游戏引擎依赖`,
        isPhaser ? ['phaser'] : ['three', 'webgl'],
        isPhaser ? 'phaser' : 'threejs'
      );
    }
  }

  // Python ecosystem
  const pyFiles = ['pyproject.toml', 'requirements.txt', 'setup.py'];
  const pyContent = pyFiles.map((f) => readTextSafe(path.join(projectRoot, f))).join('\n').toLowerCase();
  if (pyContent.trim()) {
    addSignal('python', 'Python', '检测到 Python 项目配置文件', ['python', 'pytest', 'fastapi', 'django'], 'python');
    if (pyContent.includes('fastapi')) {
      addSignal('fastapi', 'FastAPI', '检测到 FastAPI 依赖', ['fastapi', 'api', 'openapi'], 'fastapi');
    }
    if (pyContent.includes('langchain') || pyContent.includes('langgraph') || pyContent.includes('openai') || pyContent.includes('anthropic')) {
      addSignal('ai-agent', 'AI / LLM Agent', '检测到 LLM / Agent 框架依赖', ['agent', 'langchain', 'langgraph', 'mcp', 'prompt'], 'agent');
    }
    if (pyContent.includes('torch') || pyContent.includes('transformers')) {
      addSignal('ml-pytorch', 'PyTorch / ML', '检测到深度学习依赖（PyTorch/Transformers）', ['pytorch', 'ml', 'huggingface'], 'pytorch');
    }
  }

  // Go / Rust / Java / Swift / Flutter
  if (exists('go.mod')) {
    addSignal('golang', 'Go', '检测到 go.mod', ['golang', 'go-'], 'golang');
  }
  if (exists('Cargo.toml')) {
    addSignal('rust', 'Rust', '检测到 Cargo.toml', ['rust', 'cargo'], 'rust');
  }
  if (exists('pom.xml') || exists('build.gradle') || exists('build.gradle.kts')) {
    addSignal('java', 'Java / Spring', '检测到 Maven/Gradle 构建文件', ['java', 'spring'], 'java spring');
  }
  if (exists('pubspec.yaml')) {
    addSignal('flutter', 'Flutter / Dart', '检测到 pubspec.yaml', ['flutter', 'dart'], 'flutter');
  }

  // Infra / DevOps
  if (exists('Dockerfile') || exists('docker-compose.yml') || exists('docker-compose.yaml')) {
    addSignal('docker', 'Docker / DevOps', '检测到 Docker 配置文件', ['docker', 'container', 'devops'], 'docker');
  }
  if (exists('k8s') || exists('helm') || exists('terraform')) {
    addSignal('cloud-infra', 'Kubernetes / Terraform', '检测到云原生部署目录', ['kubernetes', 'k8s', 'terraform', 'helm'], 'kubernetes');
  }

  // Structural heuristics (fallback / general engineering)
  if (exists('frontend') || exists('.impeccable') || exists('web')) {
    addSignal('frontend-ui', 'Frontend UI', '检测到前端目录（frontend/ 或 web/）', ['frontend-design', 'impeccable', 'ui-ux', 'playground'], 'frontend design');
  }
  if (exists('docs')) {
    addSignal('docs', 'Documentation', '检测到 docs/ 文档目录', ['mermaid', 'docs', 'markdown', 'slide', 'research', 'shuorenhua'], 'documentation');
  }
  if (exists('.git')) {
    addSignal('git-dev', 'Git Engineering & Code Review', '检测到 Git 工程仓库', ['code-review', 'review-pr', 'feature-dev', 'code-simplifier', 'commit'], 'code review');
  }

  return signals;
}

export function getProjectStatus(projectRoot, warehouseDir = WAREHOUSE_DIR) {
  const skillsDir = path.join(projectRoot, '.agents', 'skills');
  const nativeSkills = [];
  const injectedSkills = [];

  if (fs.existsSync(skillsDir)) {
    for (const entry of fs.readdirSync(skillsDir).sort()) {
      if (entry.startsWith('.')) continue;
      const full = path.join(skillsDir, entry);
      const stat = fs.lstatSync(full);
      if (stat.isSymbolicLink()) {
        injectedSkills.push({
          name: entry,
          mode: 'symlink',
          source: fs.readlinkSync(full)
        });
      } else if (stat.isDirectory()) {
        const markerPath = path.join(full, ORIGIN_MARKER);
        if (fs.existsSync(markerPath)) {
          let meta = {};
          try {
            meta = JSON.parse(fs.readFileSync(markerPath, 'utf8'));
          } catch {}
          injectedSkills.push({
            name: entry,
            mode: 'copy',
            category: meta.category || null,
            source: meta.sourcePath || meta.sourceRepo || null,
            stars: meta.stars ?? null,
            injectedAt: meta.injectedAt || null
          });
        } else if (fs.existsSync(path.join(full, 'SKILL.md'))) {
          nativeSkills.push(entry);
        }
      }
    }
  }

  return {
    projectRoot,
    warehouseIndex: path.join(warehouseDir, 'README.md'),
    nativeSkills,
    injectedSkills
  };
}

export function recommendForProject(projectRoot, warehouseDir = WAREHOUSE_DIR) {
  const { categories, skillMap, looseSkills } = scanWarehouse(warehouseDir);
  const status = getProjectStatus(projectRoot, warehouseDir);
  const installedSet = new Set([
    ...status.nativeSkills,
    ...status.injectedSkills.map((s) => s.name)
  ]);

  const allLocalSkills = [...skillMap.values()];
  const signals = detectProjectStack(projectRoot);
  const groups = [];
  const uncoveredStack = [];

  for (const sig of signals) {
    const scored = [];
    for (const skill of allLocalSkills) {
      if (installedSet.has(skill.name)) continue;
      const nameLower = skill.name.toLowerCase();
      const catLower = (skill.category || '').toLowerCase();
      const descLower = (skill.description || '').toLowerCase();
      let score = 0;

      for (const kw of sig.matchKeywords) {
        const k = kw.toLowerCase();
        if (nameLower === k) score += 10;
        else if (nameLower.includes(k)) score += 6;
        else if (catLower.includes(k)) score += 3;
        else if (descLower.includes(k)) score += 2;
      }

      if (score >= 4) {
        scored.push({ skill, score });
      }
    }

    scored.sort((a, b) => b.score - a.score || a.skill.name.localeCompare(b.skill.name));
    const topMatches = scored.slice(0, 6).map((x) => x.skill);

    if (topMatches.length > 0) {
      groups.push({
        signal: sig.id,
        label: sig.label,
        reason: sig.reason,
        skills: topMatches
      });
    } else {
      uncoveredStack.push({
        signal: sig.id,
        label: sig.label,
        reason: sig.reason,
        suggestedQuery: sig.findQuery
      });
    }
  }

  const warehouseEmpty = categories.length === 0 && looseSkills.length === 0;
  const needsFindSkills = warehouseEmpty || uncoveredStack.length > 0 || groups.length === 0;
  const suggestedFindQueries = [
    ...new Set(
      uncoveredStack.length > 0
        ? uncoveredStack.map((u) => u.suggestedQuery)
        : signals.slice(0, 3).map((s) => s.findQuery)
    )
  ];

  return {
    projectRoot,
    warehouseEmpty,
    detectedStack: signals.map((s) => ({ id: s.id, label: s.label, reason: s.reason })),
    installedNative: status.nativeSkills,
    installedInjected: status.injectedSkills,
    recommendedGroups: groups,
    uncoveredStack,
    needsFindSkills,
    suggestedFindQueries
  };
}

export function ensureGitExclude(projectRoot, relEntry) {
  const excludeFile = path.join(projectRoot, '.git', 'info', 'exclude');
  if (!fs.existsSync(path.dirname(excludeFile))) return false;
  let content = fs.existsSync(excludeFile) ? fs.readFileSync(excludeFile, 'utf8') : '';
  const lines = new Set(content.split(/\r?\n/));
  if (!lines.has(relEntry)) {
    content = content.replace(/\s*$/, '') + `\n${relEntry}\n`;
    fs.writeFileSync(excludeFile, content);
    return true;
  }
  return false;
}

export function removeGitExclude(projectRoot, relEntry) {
  const excludeFile = path.join(projectRoot, '.git', 'info', 'exclude');
  if (!fs.existsSync(excludeFile)) return;
  const lines = fs.readFileSync(excludeFile, 'utf8').split(/\r?\n/);
  const filtered = lines.filter((l) => l.trim() !== relEntry);
  fs.writeFileSync(excludeFile, filtered.join('\n'));
}

export function resolveTargets(targets, warehouseDir = WAREHOUSE_DIR) {
  const { categories, skillMap } = scanWarehouse(warehouseDir);
  const resolved = [];
  const seen = new Set();

  for (const t of targets) {
    const cat = categories.find((c) => c.category === t);
    if (cat) {
      for (const s of cat.skills) {
        if (!seen.has(s.name)) {
          seen.add(s.name);
          resolved.push(s);
        }
      }
      continue;
    }
    const skillName = t.includes('/') ? path.basename(t) : t;
    if (skillMap.has(skillName) && !seen.has(skillName)) {
      seen.add(skillName);
      resolved.push(skillMap.get(skillName));
    }
  }
  return resolved;
}

export function injectSkills(projectRoot, targets, { mode = 'copy', excludeGit = true, warehouseDir = WAREHOUSE_DIR } = {}) {
  const items = resolveTargets(targets, warehouseDir);
  const destSkillsDir = path.join(projectRoot, '.agents', 'skills');
  fs.mkdirSync(destSkillsDir, { recursive: true });

  const injected = [];
  const skipped = [];

  for (const item of items) {
    const dest = path.join(destSkillsDir, item.name);
    if (fs.existsSync(dest)) {
      const stat = fs.lstatSync(dest);
      const isManagedCopy = stat.isDirectory() && fs.existsSync(path.join(dest, ORIGIN_MARKER));
      if (!stat.isSymbolicLink() && !isManagedCopy) {
        skipped.push({
          name: item.name,
          reason: '项目 .agents/skills/ 下已存在同名原生技能目录，受保护跳过'
        });
        continue;
      }
      fs.rmSync(dest, { recursive: true, force: true });
    }

    if (mode === 'symlink') {
      fs.symlinkSync(item.sourcePath, dest);
    } else {
      fs.cpSync(item.sourcePath, dest, { recursive: true, dereference: true });
      fs.writeFileSync(
        path.join(dest, ORIGIN_MARKER),
        JSON.stringify(
          {
            name: item.name,
            category: item.category,
            sourcePath: item.sourcePath,
            injectedAt: new Date().toISOString()
          },
          null,
          2
        ) + '\n'
      );
    }

    if (excludeGit) {
      ensureGitExclude(projectRoot, `.agents/skills/${item.name}`);
    }

    injected.push({
      name: item.name,
      category: item.category,
      mode,
      destPath: dest
    });
  }

  return { projectRoot, mode, injected, skipped };
}

export function removeSkills(projectRoot, targets, warehouseDir = WAREHOUSE_DIR) {
  const destSkillsDir = path.join(projectRoot, '.agents', 'skills');
  const removed = [];
  const skipped = [];
  if (!fs.existsSync(destSkillsDir)) return { projectRoot, removed, skipped };

  const isAll = targets.includes('all');
  const resolvedNames = isAll
    ? null
    : new Set([
        ...targets.map((t) => (t.includes('/') ? path.basename(t) : t)),
        ...resolveTargets(targets, warehouseDir).map((i) => i.name)
      ]);

  for (const entry of fs.readdirSync(destSkillsDir)) {
    if (!isAll && !resolvedNames.has(entry)) continue;
    const full = path.join(destSkillsDir, entry);
    const stat = fs.lstatSync(full);
    const isManagedCopy = stat.isDirectory() && fs.existsSync(path.join(full, ORIGIN_MARKER));

    if (stat.isSymbolicLink() || isManagedCopy) {
      fs.rmSync(full, { recursive: true, force: true });
      removeGitExclude(projectRoot, `.agents/skills/${entry}`);
      removed.push(entry);
    } else {
      skipped.push({ name: entry, reason: '项目原生技能目录，受保护不删除' });
    }
  }

  return { projectRoot, removed, skipped };
}
