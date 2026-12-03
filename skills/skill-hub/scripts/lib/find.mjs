import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  WAREHOUSE_DIR,
  ORIGIN_MARKER,
  scanWarehouse,
  parseFrontmatter,
  suggestCategoryForSkill,
  rebuildWarehouseIndex
} from './warehouse.mjs';
import { ensureGitExclude, recommendForProject } from './project.mjs';

export const WAREHOUSE_SOURCE_MARKER = '.skill-hub-source.json';
const CLI_PATH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../skill-hub.mjs');

let cachedGithubToken;
function getGithubToken() {
  if (cachedGithubToken !== undefined) return cachedGithubToken;
  if (process.env.GITHUB_TOKEN) {
    cachedGithubToken = process.env.GITHUB_TOKEN.trim();
    return cachedGithubToken;
  }
  if (process.env.GH_TOKEN) {
    cachedGithubToken = process.env.GH_TOKEN.trim();
    return cachedGithubToken;
  }
  try {
    const token = execFileSync('gh', ['auth', 'token'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 3000
    }).trim();
    cachedGithubToken = token || null;
  } catch {
    cachedGithubToken = null;
  }
  return cachedGithubToken;
}

function githubHeaders() {
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'skill-hub-cli'
  };
  const token = getGithubToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function fetchJsonWithTimeout(url, options = {}, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function isGithubRepoSlug(source) {
  return typeof source === 'string' && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(source);
}

export async function fetchGithubRepoMeta(repoSlug) {
  if (!isGithubRepoSlug(repoSlug)) return null;
  const data = await fetchJsonWithTimeout(
    `https://api.github.com/repos/${repoSlug}`,
    { headers: githubHeaders() },
    7000
  );
  if (!data || typeof data.stargazers_count !== 'number') return null;
  return {
    repo: data.full_name,
    stars: data.stargazers_count,
    description: data.description || '',
    url: data.html_url,
    updatedAt: data.pushed_at || data.updated_at || null
  };
}

async function searchSkillsSh(query, limit = 20) {
  const url = `https://skills.sh/api/search?q=${encodeURIComponent(query)}&limit=${Math.min(limit, 30)}`;
  const data = await fetchJsonWithTimeout(url, { headers: { 'User-Agent': 'skill-hub-cli' } }, 8000);
  if (!data || !Array.isArray(data.skills)) return [];

  return data.skills
    .filter((s) => isGithubRepoSlug(s.source))
    .map((s) => ({
      source: 'skills.sh',
      repo: s.source,
      skillId: s.skillId || s.name,
      name: s.name || s.skillId,
      installs: typeof s.installs === 'number' ? s.installs : 0,
      stars: null,
      description: '',
      url: `https://github.com/${s.source}`,
      skillsShUrl: `https://skills.sh/${s.id || `${s.source}/${s.skillId}`}`
    }));
}

async function searchGithubSkillRepos(query, limit = 10) {
  const q = `${query} ("SKILL.md" OR "agent skills" OR "claude skill" OR topic:agent-skills)`;
  const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&sort=stars&order=desc&per_page=${Math.min(limit, 20)}`;
  const data = await fetchJsonWithTimeout(url, { headers: githubHeaders() }, 8000);
  if (!data || !Array.isArray(data.items)) return [];

  return data.items.map((r) => ({
    source: 'github',
    repo: r.full_name,
    skillId: null,
    name: r.name,
    installs: null,
    stars: r.stargazers_count ?? 0,
    description: r.description || '',
    url: r.html_url,
    updatedAt: r.pushed_at || r.updated_at || null
  }));
}

/**
 * Search community skills for one or more queries and rank strictly by GitHub stars (desc),
 * with installs (desc) as tie-breaker.
 */
export async function findSkills({
  queries = [],
  projectRoot = null,
  limit = 10,
  source = 'all',
  warehouseDir = WAREHOUSE_DIR
} = {}) {
  const { skillMap } = scanWarehouse(warehouseDir);

  let effectiveQueries = queries.filter(Boolean);
  let inferredFromProject = false;
  let uncoveredStack = [];

  if (effectiveQueries.length === 0 && projectRoot) {
    const rec = recommendForProject(projectRoot, warehouseDir);
    uncoveredStack = rec.uncoveredStack;
    effectiveQueries = rec.suggestedFindQueries;
    inferredFromProject = true;
  }

  if (effectiveQueries.length === 0) {
    return {
      queries: [],
      inferredFromProject,
      sortedBy: 'stars_desc',
      results: [],
      note: '请提供搜索关键词（例如 skill-hub.mjs find react prisma），或传入 --project <root> 自动根据未覆盖的技术栈搜索。'
    };
  }

  const candidates = [];

  // Search up to 4 queries in parallel to stay fast and polite to APIs
  const boundedQueries = effectiveQueries.slice(0, 4);
  await Promise.all(
    boundedQueries.map(async (q) => {
      const jobs = [];
      if (source === 'all' || source === 'skills.sh') {
        jobs.push(searchSkillsSh(q, Math.max(limit, 15)));
      }
      if (source === 'all' || source === 'github') {
        jobs.push(searchGithubSkillRepos(q, Math.max(Math.ceil(limit / 2), 6)));
      }
      const batches = await Promise.all(jobs);
      for (const batch of batches) {
        for (const item of batch) {
          candidates.push({ ...item, matchedQuery: q });
        }
      }
    })
  );

  // Deduplicate by repo + skillId (prefer skills.sh entry when same repo has concrete skillId)
  const dedupedMap = new Map();
  for (const item of candidates) {
    const key = `${item.repo.toLowerCase()}::${(item.skillId || '').toLowerCase()}`;
    const existing = dedupedMap.get(key);
    if (!existing) {
      dedupedMap.set(key, item);
    } else {
      if ((item.stars ?? -1) > (existing.stars ?? -1)) existing.stars = item.stars;
      if ((item.installs ?? -1) > (existing.installs ?? -1)) existing.installs = item.installs;
      if (!existing.description && item.description) existing.description = item.description;
    }
  }

  // Enrich GitHub stars for unique repos missing stars
  const uniqueReposToFetch = [
    ...new Set(
      [...dedupedMap.values()]
        .filter((item) => item.stars === null && isGithubRepoSlug(item.repo))
        .map((item) => item.repo)
    )
  ].slice(0, 25);

  const repoMetaMap = new Map();
  await Promise.all(
    uniqueReposToFetch.map(async (repoSlug) => {
      const meta = await fetchGithubRepoMeta(repoSlug);
      if (meta) repoMetaMap.set(repoSlug.toLowerCase(), meta);
    })
  );

  const enriched = [...dedupedMap.values()].map((item) => {
    const meta = repoMetaMap.get(item.repo.toLowerCase());
    const stars = meta ? meta.stars : (item.stars ?? 0);
    const description = item.description || (meta ? meta.description : '');
    const updatedAt = item.updatedAt || (meta ? meta.updatedAt : null);
    const skillName = item.skillId || item.name;
    const queryTokens = (item.matchedQuery || '')
      .toLowerCase()
      .split(/[\s,+/]+/)
      .filter((t) => t.length >= 2);
    const nameAndRepo = `${skillName} ${item.repo}`.toLowerCase();
    const descLower = description.toLowerCase();
    const directMatch =
      queryTokens.length === 0 ||
      queryTokens.some((t) => nameAndRepo.includes(t)) ||
      queryTokens.every((t) => descLower.includes(t));

    return {
      name: skillName,
      repo: item.repo,
      skillId: item.skillId,
      stars,
      installs: item.installs,
      source: item.source,
      matchedQuery: item.matchedQuery,
      directMatch,
      description: description.slice(0, 180),
      url: item.url,
      skillsShUrl: item.skillsShUrl || null,
      updatedAt,
      alreadyInWarehouse: skillMap.has(skillName),
      installCommand: item.skillId
        ? `node "${CLI_PATH}" install ${item.repo} --skill ${item.skillId} --confirmed-by-user`
        : `node "${CLI_PATH}" install ${item.repo} --confirmed-by-user`,
      npxSkillsCommand: item.skillId
        ? `npx skills add ${item.repo} --skill ${item.skillId}`
        : `npx skills add ${item.repo}`
    };
  });

  // Prioritize direct keyword matches first, then strictly sort by GitHub stars (desc), installs (desc)
  enriched.sort(
    (a, b) =>
      Number(b.directMatch) - Number(a.directMatch) ||
      (b.stars ?? 0) - (a.stars ?? 0) ||
      (b.installs ?? 0) - (a.installs ?? 0) ||
      a.name.localeCompare(b.name)
  );

  const repoCount = new Map();
  const ranked = [];
  for (const item of enriched) {
    const key = item.repo.toLowerCase();
    const count = repoCount.get(key) || 0;
    if (count >= 2) continue;
    repoCount.set(key, count + 1);
    ranked.push(item);
    if (ranked.length >= limit) break;
  }

  return {
    queries: boundedQueries,
    inferredFromProject,
    uncoveredStack,
    sortedBy: 'stars_desc',
    totalFound: ranked.length,
    results: ranked
  };
}

function findSkillDirsInRepo(rootDir, maxDepth = 4) {
  const found = [];
  function walk(dir, depth) {
    if (depth > maxDepth) return;
    if (fs.existsSync(path.join(dir, 'SKILL.md'))) {
      const fm = parseFrontmatter(path.join(dir, 'SKILL.md'));
      const dirName = path.basename(dir);
      found.push({
        dir,
        dirName,
        skillName: fm.name || dirName,
        description: fm.description
      });
      return;
    }
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of entries) {
      if (!ent.isDirectory()) continue;
      if (ent.name.startsWith('.') || ent.name === 'node_modules') continue;
      walk(path.join(dir, ent.name), depth + 1);
    }
  }
  walk(rootDir, 0);
  return found;
}

/**
 * Install one or more skills from a GitHub repo (<owner/repo>) into:
 * - warehouse (~/.agents/skills/<category>/<skill>)
 * - project (<project>/.agents/skills/<skill>)
 * - both (default: archive into warehouse + inject into project)
 */
export async function installRemoteSkill({
  repo,
  skillId = null,
  to = 'both',
  category = null,
  mode = 'copy',
  projectRoot = null,
  excludeGit = true,
  warehouseDir = WAREHOUSE_DIR
} = {}) {
  if (!isGithubRepoSlug(repo)) {
    throw new Error(`Invalid GitHub repo format "${repo}". Expected <owner/repo>.`);
  }
  if ((to === 'project' || to === 'both') && !projectRoot) {
    throw new Error('Installing to project requires --project <project_root>.');
  }

  const repoMeta = await fetchGithubRepoMeta(repo);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skill-hub-install-'));
  const cloneUrl = `https://github.com/${repo}.git`;

  try {
    execFileSync('git', ['clone', '--depth', '1', cloneUrl, tmpDir], {
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 45000
    });

    const discovered = findSkillDirsInRepo(tmpDir);
    if (discovered.length === 0) {
      throw new Error(`仓库 ${repo} 中未找到任何 SKILL.md。`);
    }

    let selected = discovered;
    if (skillId) {
      const targetLower = skillId.toLowerCase();
      selected = discovered.filter(
        (d) =>
          d.dirName.toLowerCase() === targetLower ||
          d.skillName.toLowerCase() === targetLower
      );
      if (selected.length === 0) {
        throw new Error(
          `仓库 ${repo} 中未找到技能 "${skillId}"。可用技能：${discovered.map((d) => d.dirName).join(', ')}`
        );
      }
    } else if (discovered.length > 1) {
      return {
        installed: [],
        needsSkillSelection: true,
        repo,
        stars: repoMeta?.stars ?? null,
        availableSkills: discovered.map((d) => ({
          skillId: d.dirName,
          name: d.skillName,
          description: d.description
        })),
        note: '该仓库包含多个技能，请通过 --skill <skillId> 指定要安装的技能。'
      };
    }

    const { categories } = scanWarehouse(warehouseDir);
    const existingCats = categories.map((c) => c.category);
    const installed = [];
    const skipped = [];

    for (const item of selected) {
      const cleanName = item.dirName === path.basename(tmpDir) ? repo.split('/')[1] : item.dirName;
      const targetCat =
        category || suggestCategoryForSkill(cleanName, item.description, existingCats, []);
      let warehousePath = null;
      let projectPath = null;

      if (to === 'warehouse' || to === 'both') {
        warehousePath = path.join(warehouseDir, targetCat, cleanName);
        fs.mkdirSync(path.dirname(warehousePath), { recursive: true });
        if (fs.existsSync(warehousePath)) {
          fs.rmSync(warehousePath, { recursive: true, force: true });
        }
        fs.cpSync(item.dir, warehousePath, { recursive: true, dereference: true });
        // Remove .git if root repo was a single skill
        const nestedGit = path.join(warehousePath, '.git');
        if (fs.existsSync(nestedGit)) {
          fs.rmSync(nestedGit, { recursive: true, force: true });
        }
        fs.writeFileSync(
          path.join(warehousePath, WAREHOUSE_SOURCE_MARKER),
          JSON.stringify(
            {
              name: cleanName,
              repo,
              skillId: skillId || item.dirName,
              stars: repoMeta?.stars ?? null,
              installedAt: new Date().toISOString()
            },
            null,
            2
          ) + '\n'
        );
      }

      if (to === 'project' || to === 'both') {
        const destSkillsDir = path.join(projectRoot, '.agents', 'skills');
        fs.mkdirSync(destSkillsDir, { recursive: true });
        projectPath = path.join(destSkillsDir, cleanName);

        if (fs.existsSync(projectPath)) {
          const stat = fs.lstatSync(projectPath);
          const isManaged = stat.isDirectory() && fs.existsSync(path.join(projectPath, ORIGIN_MARKER));
          if (!stat.isSymbolicLink() && !isManaged) {
            skipped.push({
              name: cleanName,
              reason: '项目 .agents/skills/ 已存在同名原生技能，受保护跳过'
            });
            continue;
          }
          fs.rmSync(projectPath, { recursive: true, force: true });
        }

        if (mode === 'symlink' && warehousePath) {
          fs.symlinkSync(warehousePath, projectPath);
        } else {
          const copySrc = warehousePath || item.dir;
          fs.cpSync(copySrc, projectPath, { recursive: true, dereference: true });
          const nestedGit = path.join(projectPath, '.git');
          if (fs.existsSync(nestedGit)) {
            fs.rmSync(nestedGit, { recursive: true, force: true });
          }
          fs.writeFileSync(
            path.join(projectPath, ORIGIN_MARKER),
            JSON.stringify(
              {
                name: cleanName,
                category: targetCat,
                sourcePath: warehousePath,
                sourceRepo: repo,
                skillId: skillId || item.dirName,
                stars: repoMeta?.stars ?? null,
                injectedAt: new Date().toISOString()
              },
              null,
              2
            ) + '\n'
          );
        }

        if (excludeGit) {
          ensureGitExclude(projectRoot, `.agents/skills/${cleanName}`);
        }
      }

      installed.push({
        name: cleanName,
        repo,
        stars: repoMeta?.stars ?? null,
        category: targetCat,
        to,
        mode: to === 'warehouse' ? null : mode,
        warehousePath,
        projectPath
      });
    }

    const indexResult =
      to === 'warehouse' || to === 'both' ? rebuildWarehouseIndex(warehouseDir) : null;

    return {
      repo,
      stars: repoMeta?.stars ?? null,
      installed,
      skipped,
      indexResult
    };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}
