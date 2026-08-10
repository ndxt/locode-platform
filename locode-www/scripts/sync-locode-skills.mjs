#!/usr/bin/env node
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createSkillsBundle,
  resolveCanonicalSkillsRoot,
  SKILL_NAMES,
  writeSkillFiles,
} from '../packages/locode-skills/src/manifest.mjs';

const scriptPath = fileURLToPath(import.meta.url);

function printUsage() {
  console.log(`Usage: node scripts/sync-locode-skills.mjs [options]

Options:
  --dry-run          Print planned sync actions without changing files.
  --source <path>    Source skills directory. Default: <repo>/skills.
  --dest <path>      Destination skills directory. Default: ~/.agents/skills.
  --help             Show this help.
`);
}

export function parseArgs(argv) {
  const options = {
    dryRun: false,
    source: resolveCanonicalSkillsRoot(),
    dest: path.join(os.homedir(), '.agents', 'skills'),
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

export async function syncLocodeSkills({ source, dest, dryRun = false }) {
  if (!(await pathExists(source))) {
    throw new Error(`Source skills directory does not exist: ${source}`);
  }
  const bundle = createSkillsBundle(source);
  if (!dryRun) await fs.mkdir(dest, { recursive: true });
  const actions = [];

  for (const name of SKILL_NAMES) {
    const sourcePath = path.join(source, name);
    const destPath = path.join(dest, name);
    const action = (await pathExists(destPath)) ? 'overwrite' : 'install';
    actions.push({ name, sourcePath, destPath, action });
    if (dryRun) continue;
    const files = bundle.filesBySkill.get(name);
    if (!files) throw new Error(`Locode skill bundle is incomplete: ${name}`);
    writeSkillFiles(files, destPath);
  }
  return actions;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    printUsage();
    return;
  }

  const actions = await syncLocodeSkills(options);
  for (const action of actions) {
    if (options.dryRun) {
      console.log(`[dry-run] ${action.action}: ${action.name}`);
      console.log(`  from: ${action.sourcePath}`);
      console.log(`  to:   ${action.destPath}`);
    } else {
      console.log(`${action.action}: ${action.name}`);
    }
  }
  const mode = options.dryRun ? 'Dry run complete' : 'Sync complete';
  console.log(`${mode}: ${actions.length} locode skill(s).`);
  if (!options.dryRun) console.log('Restart your agent client to pick up updated skills.');
}

if (process.argv[1] && path.resolve(process.argv[1]) === scriptPath) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
