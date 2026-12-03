import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  WAREHOUSE_DIR,
  ORIGIN_MARKER,
  scanWarehouse,
  rebuildWarehouseIndex
} from './warehouse.mjs';
import {
  getProjectStatus,
  recommendForProject
} from './project.mjs';
import {
  fetchGithubRepoMeta,
  installRemoteSkill,
  WAREHOUSE_SOURCE_MARKER
} from './find.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const REPO_ROOT = path.resolve(__dirname, '../../../..');
export const CLI_PATH = path.resolve(__dirname, '../skill-hub.mjs');

function hashDirectory(dirPath, ignoreNames = new Set([ORIGIN_MARKER, WAREHOUSE_SOURCE_MARKER, '.git', '.DS_Store'])) {
  if (!dirPath || !fs.existsSync(dirPath)) return null;
  const hash = crypto.createHash('sha256');

  function walk(curDir, relPrefix) {
    const entries = fs.readdirSync(curDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const ent of entries) {
      if (ignoreNames.has(ent.name)) continue;
      const full = path.join(curDir, ent.name);
      const rel = relPrefix ? `${relPrefix}/${ent.name}` : ent.name;
      if (ent.isDirectory()) {
        hash.update(`D:${rel}\n`);
        walk(full, rel);
      } else if (ent.isFile()) {
        hash.update(`F:${rel}\n`);
        hash.update(fs.readFileSync(full));
        hash.update('\n');
      } else if (ent.isSymbolicLink()) {
        hash.update(`L:${rel}->${fs.readlinkSync(full)}\n`);
      }
    }
  }

  walk(dirPath, '');
  return hash.digest('hex');
}

function readJsonSafe(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

/**
 * Update installed skills (sync outdated local copies, check/pull remote GitHub upstream)
 * AND incrementally re-scan the project's tech stack for newly uncovered dependencies.
 * Default is dry-run; pass apply=true to write updates.
 */
export async function updateSkills({
  projectRoot = null,
  warehouse = false,
  remote = false,
  apply = false,
  warehouseDir = WAREHOUSE_DIR
} = {}) {
  const result = {
    dryRun: !apply,
    projectRoot,
    warehouseDir,
    remoteChecked: remote,
    projectSync: null,
    incrementalStackCheck: null,
    warehouseRemoteSync: null
  };

  // 1. Project skill sync + incremental tech-stack check
  if (projectRoot && fs.existsSync(projectRoot)) {
    const status = getProjectStatus(projectRoot, warehouseDir);
    const { skillMap } = scanWarehouse(warehouseDir);
    const outdatedLocal = [];
    const upToDate = [];
    const remoteOutdated = [];
    const symlinkSynced = [];
    const appliedLocal = [];
    const appliedRemote = [];
    const errors = [];

    for (const item of status.injectedSkills) {
      const destPath = path.join(projectRoot, '.agents', 'skills', item.name);

      if (item.mode === 'symlink') {
        symlinkSynced.push({ name: item.name, source: item.source });
        continue;
      }

      const origin = readJsonSafe(path.join(destPath, ORIGIN_MARKER)) || {};
      const warehouseItem = skillMap.get(item.name);
      const sourcePath = origin.sourcePath && fs.existsSync(origin.sourcePath)
        ? origin.sourcePath
        : warehouseItem?.sourcePath || null;

      // Check remote upstream if requested and sourceRepo exists
      if (remote && origin.sourceRepo) {
        const meta = await fetchGithubRepoMeta(origin.sourceRepo);
        const upstreamUpdated = meta?.updatedAt ? Date.parse(meta.updatedAt) : null;
        const localInstalled = origin.injectedAt ? Date.parse(origin.injectedAt) : 0;
        const hasNewerUpstream = upstreamUpdated && upstreamUpdated > localInstalled;

        if (hasNewerUpstream) {
          const entry = {
            name: item.name,
            repo: origin.sourceRepo,
            skillId: origin.skillId || item.name,
            stars: meta?.stars ?? origin.stars ?? null,
            installedAt: origin.injectedAt || null,
            upstreamUpdatedAt: meta?.updatedAt || null
          };
          remoteOutdated.push(entry);

          if (apply) {
            try {
              const res = await installRemoteSkill({
                repo: origin.sourceRepo,
                skillId: origin.skillId || item.name,
                to: sourcePath ? 'both' : 'project',
                category: origin.category || warehouseItem?.category || null,
                mode: 'copy',
                projectRoot,
                warehouseDir
              });
              appliedRemote.push({ name: item.name, repo: origin.sourceRepo, stars: res.stars });
              continue;
            } catch (err) {
              errors.push({ name: item.name, repo: origin.sourceRepo, error: err.message });
            }
          }
        }
      }

      // Compare local copy vs warehouse copy
      if (sourcePath && fs.existsSync(sourcePath)) {
        const destHash = hashDirectory(destPath);
        const srcHash = hashDirectory(sourcePath);

        if (destHash !== srcHash) {
          outdatedLocal.push({
            name: item.name,
            sourcePath,
            category: origin.category || warehouseItem?.category || null
          });

          if (apply) {
            fs.rmSync(destPath, { recursive: true, force: true });
            fs.cpSync(sourcePath, destPath, { recursive: true, dereference: true });
            fs.writeFileSync(
              path.join(destPath, ORIGIN_MARKER),
              JSON.stringify(
                {
                  ...origin,
                  name: item.name,
                  category: origin.category || warehouseItem?.category || null,
                  sourcePath,
                  injectedAt: new Date().toISOString()
                },
                null,
                2
              ) + '\n'
            );
            appliedLocal.push({ name: item.name, sourcePath });
          }
        } else {
          upToDate.push(item.name);
        }
      } else {
        upToDate.push(item.name);
      }
    }

    result.projectSync = {
      nativeProtected: status.nativeSkills,
      symlinkSynced,
      upToDate,
      outdatedLocal,
      remoteOutdated,
      appliedLocal,
      appliedRemote,
      errors
    };

    // Incremental tech-stack re-check (finds newly added dependencies even when project already has skills!)
    const rec = recommendForProject(projectRoot, warehouseDir);
    result.incrementalStackCheck = {
      detectedStack: rec.detectedStack,
      newLocalRecommendations: rec.recommendedGroups,
      uncoveredStack: rec.uncoveredStack,
      needsFindSkills: rec.needsFindSkills,
      suggestedFindQueries: rec.suggestedFindQueries
    };
  }

  // 2. Optional warehouse-wide remote update check/sync
  if (warehouse) {
    const { categories } = scanWarehouse(warehouseDir);
    const tracked = [];
    const outdated = [];
    const updated = [];
    const errors = [];

    for (const cat of categories) {
      for (const s of cat.skills) {
        const metaFile = path.join(s.sourcePath, WAREHOUSE_SOURCE_MARKER);
        const srcMeta = readJsonSafe(metaFile);
        if (!srcMeta || !srcMeta.repo) continue;
        tracked.push({ name: s.name, category: cat.category, repo: srcMeta.repo, skillId: srcMeta.skillId || s.name });

        const ghMeta = await fetchGithubRepoMeta(srcMeta.repo);
        const upstreamTs = ghMeta?.updatedAt ? Date.parse(ghMeta.updatedAt) : null;
        const localTs = srcMeta.installedAt ? Date.parse(srcMeta.installedAt) : 0;
        if (upstreamTs && upstreamTs > localTs) {
          outdated.push({
            name: s.name,
            category: cat.category,
            repo: srcMeta.repo,
            skillId: srcMeta.skillId || s.name,
            stars: ghMeta?.stars ?? srcMeta.stars ?? null,
            installedAt: srcMeta.installedAt,
            upstreamUpdatedAt: ghMeta.updatedAt
          });

          if (apply) {
            try {
              await installRemoteSkill({
                repo: srcMeta.repo,
                skillId: srcMeta.skillId || s.name,
                to: 'warehouse',
                category: cat.category,
                warehouseDir
              });
              updated.push({ name: s.name, repo: srcMeta.repo, category: cat.category });
            } catch (err) {
              errors.push({ name: s.name, repo: srcMeta.repo, error: err.message });
            }
          }
        }
      }
    }

    if (apply && updated.length > 0) {
      rebuildWarehouseIndex(warehouseDir);
    }

    result.warehouseRemoteSync = {
      trackedRemoteSkills: tracked.length,
      outdated,
      updated,
      errors
    };
  }

  if (!apply) {
    result.note =
      'Dry-run preview only. Pass --apply --confirmed-by-user after user confirmation to sync outdated skills (add --remote to check/pull GitHub upstream).';
  }

  return result;
}

/**
 * Self-update skill-hub from its git remote, dynamically resolved from where skill-hub is installed
 * (works regardless of install location / agent).
 */
export function selfUpdate({ checkOnly = false, repoDir = REPO_ROOT } = {}) {
  const gitDir = path.join(repoDir, '.git');
  if (!fs.existsSync(gitDir)) {
    return {
      ok: false,
      repoDir,
      reason: '当前 skill-hub 安装目录不是 Git 仓库，无法自动 git pull。请重新 git clone 或手动更新。'
    };
  }

  const runGit = (gitArgs) =>
    execFileSync('git', ['-C', repoDir, ...gitArgs], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 20000
    }).trim();

  const branch = runGit(['rev-parse', '--abbrev-ref', 'HEAD']);
  const beforeCommit = runGit(['rev-parse', '--short', 'HEAD']);
  const dirty = runGit(['status', '--porcelain']);

  let remoteUrl = '';
  try {
    remoteUrl = runGit(['remote', 'get-url', 'origin']);
  } catch {
    return {
      ok: false,
      repoDir,
      branch,
      beforeCommit,
      reason: '未配置 origin 远程仓库，无法拉取更新。'
    };
  }

  runGit(['fetch', 'origin', branch]);

  let behindCount = 0;
  try {
    behindCount = parseInt(runGit(['rev-list', '--count', `HEAD..origin/${branch}`]), 10) || 0;
  } catch {
    behindCount = 0;
  }

  if (checkOnly) {
    return {
      ok: true,
      checkOnly: true,
      repoDir,
      remoteUrl,
      branch,
      currentCommit: beforeCommit,
      behindCommits: behindCount,
      updateAvailable: behindCount > 0,
      hasLocalChanges: Boolean(dirty)
    };
  }

  if (dirty) {
    return {
      ok: false,
      repoDir,
      branch,
      currentCommit: beforeCommit,
      behindCommits: behindCount,
      reason: '检测到 skill-hub 目录存在未提交的本地修改，已中止 self-update 以防覆盖。请先提交或暂存本地修改。'
    };
  }

  if (behindCount === 0) {
    return {
      ok: true,
      updated: false,
      repoDir,
      remoteUrl,
      branch,
      currentCommit: beforeCommit,
      message: '已经是最新版本。'
    };
  }

  const pullOutput = runGit(['pull', '--ff-only', 'origin', branch]);
  const afterCommit = runGit(['rev-parse', '--short', 'HEAD']);

  return {
    ok: true,
    updated: beforeCommit !== afterCommit,
    repoDir,
    remoteUrl,
    branch,
    beforeCommit,
    afterCommit,
    behindCommits: behindCount,
    output: pullOutput
  };
}
