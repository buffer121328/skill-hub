#!/usr/bin/env node
import path from 'node:path';
import {
  WAREHOUSE_DIR,
  README_PATH,
  scanWarehouse,
  auditLocalSkills,
  organizeLocalSkills,
  rebuildWarehouseIndex
} from './lib/warehouse.mjs';
import {
  getProjectStatus,
  recommendForProject,
  injectSkills,
  removeSkills
} from './lib/project.mjs';
import {
  findSkills,
  installRemoteSkill
} from './lib/find.mjs';
import {
  updateSkills,
  selfUpdate
} from './lib/update.mjs';

function printHelp() {
  console.log(`Skill-Hub CLI — Agent-agnostic local skill organizer, project injector, star-ranked find-skills & updater

Usage:
  skill-hub <command> [args] [options]
  (or: node <path-to>/skill-hub.mjs <command> [args] [options])

Commands:
  catalog | list                        List local warehouse categories and project status
  status     --project <root>           Show native & injected skills in a project
  audit                                 Audit local skills (~/.agents, ~/.codex, ~/.claude, ~/.gemini, ~/.cursor)
  organize   [--apply]                  Preview (default dry-run) or execute local skills categorization & reindex
             [--move-external]          Also import unique skills from external agent dirs into warehouse
             [--clean-broken-links]     Remove broken symlinks (warehouse only unless --move-external is set)
             [--map <skill>=<cat>]      Override suggested category (repeatable)
             [--only <skill>]           Only organize specified skill(s) (repeatable)
             --confirmed-by-user        Required when passing --apply
  reindex                               Rebuild ~/.agents/skills/README.md from warehouse folders
  recommend  --project <root>           Detect project stack, match local skills & flag uncovered stack for find-skills
  find | find-skills [query...]         Search community skills (skills.sh + GitHub), ranked by GitHub stars (desc)
             [--project <root>]         Auto-infer search queries from uncovered project stack when query omitted
             [--limit <n>]              Max results (default: 10)
             [--source all|skills.sh|github]
  install    <owner/repo>               Install a skill from GitHub into warehouse and/or project
             [--skill <skillId>]        Skill subdirectory / name inside a multi-skill repo
             [--to both|warehouse|project] (default: both)
             [--category <cat>]         Target warehouse category (auto-suggested if omitted)
             [--mode copy|symlink]      Injection mode into project (default: copy)
             [--project <root>]         Target project root (required when --to is project or both)
             --confirmed-by-user        Required confirmation flag
  update     [--project <root>]         Sync outdated project copies + incrementally re-check project tech stack
             [--warehouse]              Also check/update remote GitHub skills archived in local warehouse
             [--remote]                 Check/pull upstream GitHub updates for remote-installed skills
             [--apply]                  Apply updates (default: dry-run preview)
             --confirmed-by-user        Required when passing --apply
  self-update [--check]                 Check or pull the latest skill-hub version from git remote (auto-detects install dir)
  inject     <skill|category...>        Inject local warehouse skill(s) into <project>/.agents/skills/
             --project <root>
             [--mode copy|symlink]      (default: copy)
             [--no-exclude-git]         Do not add injected entries to .git/info/exclude
             --confirmed-by-user        Required confirmation flag
  remove     <skill...|all>             Remove skill-hub managed skills from project (native skills protected)
             --project <root>
`);
}

const args = process.argv.slice(2);
const cmd = args[0] || 'catalog';

let projectRoot = process.cwd();
let explicitProject = false;
let mode = 'copy';
let excludeGit = true;
let apply = false;
let moveExternal = false;
let cleanBrokenLinks = false;
let warehouseFlag = false;
let remoteFlag = false;
let checkOnly = false;
let limit = 10;
let source = 'all';
let skillId = null;
let to = 'both';
let category = null;
const categoryOverrides = {};
const onlySkills = [];
const positional = [];

for (let i = 1; i < args.length; i++) {
  const arg = args[i];
  if (arg === '--project' && args[i + 1]) {
    projectRoot = path.resolve(args[++i]);
    explicitProject = true;
  } else if (arg === '--mode' && args[i + 1]) {
    mode = args[++i];
  } else if (arg === '--no-exclude-git') {
    excludeGit = false;
  } else if (arg === '--confirmed-by-user') {
    // Verified by PreToolUse hook
  } else if (arg === '--apply') {
    apply = true;
  } else if (arg === '--move-external') {
    moveExternal = true;
  } else if (arg === '--clean-broken-links') {
    cleanBrokenLinks = true;
  } else if (arg === '--warehouse') {
    warehouseFlag = true;
  } else if (arg === '--remote') {
    remoteFlag = true;
  } else if (arg === '--check') {
    checkOnly = true;
  } else if (arg === '--map' && args[i + 1]) {
    const pair = args[++i];
    const eqIdx = pair.indexOf('=');
    if (eqIdx > 0) {
      categoryOverrides[pair.slice(0, eqIdx)] = pair.slice(eqIdx + 1);
    }
  } else if (arg === '--only' && args[i + 1]) {
    onlySkills.push(args[++i]);
  } else if (arg === '--limit' && args[i + 1]) {
    limit = Math.max(1, Math.min(30, parseInt(args[++i], 10) || 10));
  } else if (arg === '--source' && args[i + 1]) {
    source = args[++i];
  } else if (arg === '--skill' && args[i + 1]) {
    skillId = args[++i];
  } else if (arg === '--to' && args[i + 1]) {
    to = args[++i];
  } else if (arg === '--category' && args[i + 1]) {
    category = args[++i];
  } else if (arg === '-h' || arg === '--help') {
    printHelp();
    process.exit(0);
  } else {
    positional.push(arg);
  }
}

async function main() {
  if (cmd === 'help' || cmd === '-h' || cmd === '--help') {
    printHelp();
    return;
  }

  if (cmd === 'catalog' || cmd === 'list') {
    const { categories, looseSkills } = scanWarehouse(WAREHOUSE_DIR);
    const status = getProjectStatus(projectRoot, WAREHOUSE_DIR);
    console.log(
      JSON.stringify(
        {
          warehouseDir: WAREHOUSE_DIR,
          warehouseIndex: README_PATH,
          totalCategories: categories.length,
          totalSkills: categories.reduce((acc, c) => acc + c.count, 0),
          looseSkillsCount: looseSkills.length,
          projectStatus: status,
          categories: categories.map((c) => ({
            category: c.category,
            count: c.count,
            skills: c.skills.map((s) => s.name)
          }))
        },
        null,
        2
      )
    );
  } else if (cmd === 'status') {
    console.log(JSON.stringify(getProjectStatus(projectRoot, WAREHOUSE_DIR), null, 2));
  } else if (cmd === 'audit') {
    console.log(JSON.stringify(auditLocalSkills({ warehouseDir: WAREHOUSE_DIR }), null, 2));
  } else if (cmd === 'organize') {
    console.log(
      JSON.stringify(
        organizeLocalSkills({
          warehouseDir: WAREHOUSE_DIR,
          apply,
          moveExternal,
          cleanBrokenLinks,
          categoryOverrides,
          onlySkills: onlySkills.length > 0 ? onlySkills : null
        }),
        null,
        2
      )
    );
  } else if (cmd === 'reindex') {
    console.log(JSON.stringify(rebuildWarehouseIndex(WAREHOUSE_DIR), null, 2));
  } else if (cmd === 'recommend') {
    console.log(JSON.stringify(recommendForProject(projectRoot, WAREHOUSE_DIR), null, 2));
  } else if (cmd === 'find' || cmd === 'find-skills') {
    const res = await findSkills({
      queries: positional,
      projectRoot: explicitProject || positional.length === 0 ? projectRoot : null,
      limit,
      source,
      warehouseDir: WAREHOUSE_DIR
    });
    console.log(JSON.stringify(res, null, 2));
  } else if (cmd === 'install' || cmd === 'install-remote') {
    const repo = positional[0];
    if (!repo) {
      console.error('Usage: skill-hub install <owner/repo> [--skill <skillId>] [--to both|warehouse|project] [--project <root>] --confirmed-by-user');
      process.exit(1);
    }
    const res = await installRemoteSkill({
      repo,
      skillId,
      to,
      category,
      mode,
      projectRoot: to === 'warehouse' ? null : projectRoot,
      excludeGit,
      warehouseDir: WAREHOUSE_DIR
    });
    console.log(JSON.stringify(res, null, 2));
  } else if (cmd === 'update') {
    const res = await updateSkills({
      projectRoot: explicitProject || !warehouseFlag ? projectRoot : null,
      warehouse: warehouseFlag,
      remote: remoteFlag,
      apply,
      warehouseDir: WAREHOUSE_DIR
    });
    console.log(JSON.stringify(res, null, 2));
  } else if (cmd === 'self-update') {
    console.log(JSON.stringify(selfUpdate({ checkOnly }), null, 2));
  } else if (cmd === 'inject') {
    console.log(
      JSON.stringify(
        injectSkills(projectRoot, positional, { mode, excludeGit, warehouseDir: WAREHOUSE_DIR }),
        null,
        2
      )
    );
  } else if (cmd === 'remove') {
    console.log(JSON.stringify(removeSkills(projectRoot, positional, WAREHOUSE_DIR), null, 2));
  } else {
    console.error(`Unknown command: ${cmd}. Run with --help to see available commands.`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(JSON.stringify({ error: err.message || String(err) }, null, 2));
  process.exit(1);
});
