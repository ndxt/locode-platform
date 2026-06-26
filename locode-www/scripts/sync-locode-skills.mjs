#!/usr/bin/env node
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function printUsage() {
  console.log(`Usage: node scripts/sync-locode-skills.mjs [options]

Options:
  --dry-run          Print planned sync actions without changing files.
  --source <path>    Source skills directory. Default: <repo>/skills.
  --dest <path>      Destination skills directory. Default: $CODEX_HOME/skills or ~/.codex/skills.
  --help             Show this help.
`);
}

function parseArgs(argv) {
  const options = {
    dryRun: false,
    source: path.join(repoRoot, 'skills'),
    dest: path.join(process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), 'skills'),
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--dry-run') {
      options.dryRun = true;
      continue;
    }
    if (arg === '--help' || arg === '-h') {
      options.help = true;
      continue;
    }
    if (arg === '--source') {
      const value = argv[index + 1];
      if (!value) throw new Error('--source requires a path');
      options.source = path.resolve(value);
      index += 1;
      continue;
    }
    if (arg === '--dest') {
      const value = argv[index + 1];
      if (!value) throw new Error('--dest requires a path');
      options.dest = path.resolve(value);
      index += 1;
      continue;
    }
    throw new Error(`Unknown argument: ${arg}`);
  }

  options.source = path.resolve(options.source);
  options.dest = path.resolve(options.dest);
  return options;
}

async function pathExists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function listLocodeSkills(sourceRoot) {
  const entries = await fs.readdir(sourceRoot, { withFileTypes: true });
  const skills = [];

  for (const entry of entries) {
    if (!entry.isDirectory() || !entry.name.startsWith('locode')) continue;
    const sourcePath = path.join(sourceRoot, entry.name);
    const skillFile = path.join(sourcePath, 'SKILL.md');
    if (!(await pathExists(skillFile))) {
      throw new Error(`Missing SKILL.md in source skill: ${sourcePath}`);
    }
    skills.push({
      name: entry.name,
      sourcePath,
      destPath: '',
    });
  }

  return skills.sort((left, right) => left.name.localeCompare(right.name));
}

async function syncSkill(skill, dryRun) {
  const exists = await pathExists(skill.destPath);
  const action = exists ? 'overwrite' : 'install';

  if (dryRun) {
    console.log(`[dry-run] ${action}: ${skill.name}`);
    console.log(`  from: ${skill.sourcePath}`);
    console.log(`  to:   ${skill.destPath}`);
    return;
  }

  if (exists) {
    await fs.rm(skill.destPath, { recursive: true, force: true });
  }
  await fs.cp(skill.sourcePath, skill.destPath, { recursive: true, force: true });
  console.log(`${action}: ${skill.name}`);
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    printUsage();
    return;
  }

  if (!(await pathExists(options.source))) {
    throw new Error(`Source skills directory does not exist: ${options.source}`);
  }

  const skills = await listLocodeSkills(options.source);
  if (skills.length === 0) {
    throw new Error(`No locode* skills found in: ${options.source}`);
  }

  await fs.mkdir(options.dest, { recursive: true });
  for (const skill of skills) {
    skill.destPath = path.join(options.dest, skill.name);
    await syncSkill(skill, options.dryRun);
  }

  const mode = options.dryRun ? 'Dry run complete' : 'Sync complete';
  console.log(`${mode}: ${skills.length} locode skill(s).`);
  if (!options.dryRun) {
    console.log('Restart Codex to pick up updated skills.');
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
