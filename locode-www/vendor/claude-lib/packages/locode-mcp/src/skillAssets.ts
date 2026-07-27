import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { relative, resolve } from 'node:path';

export interface LocodeSkillSummary {
  name: string;
  description: string;
  uri: string;
}

export function listLocodeSkills(): LocodeSkillSummary[] {
  const root = getSkillsRoot();
  if (!existsSync(root)) return [];
  return readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name.startsWith('locode'))
    .flatMap((entry) => {
      const skillFile = resolve(root, entry.name, 'SKILL.md');
      if (!existsSync(skillFile)) return [];
      const content = readFileSync(skillFile, 'utf8');
      return [
        {
          name: entry.name,
          description: readFrontmatterDescription(content) ?? `Locode ${entry.name} skill`,
          uri: `locode://skills/${entry.name}/SKILL.md`,
        },
      ];
    })
    .sort((left, right) => left.name.localeCompare(right.name));
}

export function readLocodeSkillFile(skillName: string, requestedPath = 'SKILL.md'): string {
  if (!/^locode(?:-[a-z0-9-]+)?$/.test(skillName)) {
    throw new Error(`Unknown Locode skill: ${skillName}`);
  }
  const root = getSkillsRoot();
  const skillRoot = resolve(root, skillName);
  const target = resolve(skillRoot, requestedPath.replaceAll('\\', '/'));
  const targetRelative = relative(skillRoot, target);
  if (
    targetRelative.startsWith('..') ||
    targetRelative.includes(`..${process.platform === 'win32' ? '\\' : '/'}`)
  ) {
    throw new Error('Skill path must stay inside the selected skill directory.');
  }
  if (!existsSync(target)) {
    throw new Error(`Skill file not found: ${skillName}/${requestedPath}`);
  }
  return readFileSync(target, 'utf8');
}

export function getLocodeSkillsCatalogText(): string {
  return JSON.stringify({ skills: listLocodeSkills() }, null, 2);
}

function getSkillsRoot(): string {
  const configured = process.env.LOCODE_MCP_SKILLS_DIR?.trim();
  if (configured) return resolve(configured);
  return resolve(process.cwd(), 'skills');
}

function readFrontmatterDescription(content: string): string | undefined {
  const match = /^---\s*[\r\n]+[\s\S]*?^description:\s*(.+?)\s*$[\s\S]*?^---\s*$/m.exec(content);
  return match?.[1]?.trim().replace(/^['"]|['"]$/g, '');
}
