import {
  inspectInstallation,
  listSkills,
  loadManifest,
  readSkillFile as readBundledSkillFile,
  resolveBundledSkillsRoot,
} from '@locode2/skills';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { relative, resolve } from 'node:path';

export interface LocodeSkillSummary {
  name: string;
  entry: string;
  description: string;
  uri: string;
  digest?: string;
  bundleVersion?: string;
}

export function listLocodeSkills(): LocodeSkillSummary[] {
  const configured = process.env.LOCODE_MCP_SKILLS_DIR?.trim();
  if (!configured) {
    const manifest = loadManifest();
    return listSkills().map((skill) => ({
      name: skill.name,
      entry: skill.entry ?? 'SKILL.md',
      description: skill.description,
      uri: skill.resourceUri,
      digest: skill.digest,
      bundleVersion: manifest.bundleVersion,
    }));
  }
  const root = resolve(configured);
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
          entry: 'SKILL.md',
          description: readFrontmatterDescription(content) ?? `Locode ${entry.name} skill`,
          uri: `locode://skills/${entry.name}/SKILL.md`,
        },
      ];
    })
    .sort((left, right) => left.name.localeCompare(right.name));
}

export function readLocodeSkillFile(skillName: string, requestedPath = 'SKILL.md'): string {
  const configured = process.env.LOCODE_MCP_SKILLS_DIR?.trim();
  if (!configured) return readBundledSkillFile(skillName, requestedPath);
  const root = resolve(configured);
  const skillRoot = resolve(root, skillName);
  const target = resolve(skillRoot, requestedPath.replaceAll('\\', '/'));
  const targetRelative = relative(skillRoot, target);
  if (
    targetRelative.startsWith('..') ||
    targetRelative.includes(`..${process.platform === 'win32' ? '\\' : '/'}`)
  ) {
    throw new Error('Skill path must stay inside the selected skill directory.');
  }
  if (!existsSync(target)) throw new Error(`Skill file not found: ${skillName}/${requestedPath}`);
  return readFileSync(target, 'utf8');
}

export function getLocodeSkillsCatalogText(): string {
  return JSON.stringify(
    { bundleVersion: loadManifest().bundleVersion, skills: listLocodeSkills() },
    null,
    2,
  );
}

export function getLocodeSkillsRoot(): string {
  return process.env.LOCODE_MCP_SKILLS_DIR?.trim()
    ? resolve(process.env.LOCODE_MCP_SKILLS_DIR)
    : resolveBundledSkillsRoot();
}

export function getLocodeSkillsBundleVersion(): string {
  return loadManifest().bundleVersion;
}

export async function hasCurrentNativeSkills(): Promise<boolean> {
  const client = process.env.LOCODE_MCP_CLIENT_KIND?.trim();
  if (!client || !['codex', 'opencode', 'claude-code'].includes(client)) return false;
  return (
    (
      await inspectInstallation({ client: client as 'codex' | 'opencode' | 'claude-code' }).catch(
        () => undefined,
      )
    )?.ok === true
  );
}

function readFrontmatterDescription(content: string): string | undefined {
  const match = /^---\s*[\r\n]+[\s\S]*?^description:\s*(.+?)\s*$[\s\S]*?^---\s*$/m.exec(content);
  return match?.[1]?.trim().replace(/^['"]|['"]$/g, '');
}
