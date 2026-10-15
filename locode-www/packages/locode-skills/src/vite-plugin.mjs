import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createSkillsBundle,
  isBundledSkillPath,
  resolveCanonicalSkillsRoot,
  SKILL_NAMES,
} from './manifest.mjs';

export const LOCODE_SKILLS_MANIFEST_VIRTUAL_ID = 'virtual:locode-skills-manifest';
const RESOLVED_VIRTUAL_ID = `\0${LOCODE_SKILLS_MANIFEST_VIRTUAL_ID}`;
const moduleDirectory = dirname(fileURLToPath(import.meta.url));

export function locodeSkillsManifestPlugin(options = {}) {
  const canonicalRoot = resolve(options.sourceRoot ?? defaultSkillsRoot());

  return {
    name: 'locode-skills-manifest',
    enforce: 'pre',
    resolveId(id) {
      if (id === LOCODE_SKILLS_MANIFEST_VIRTUAL_ID) return RESOLVED_VIRTUAL_ID;
      return undefined;
    },
    load(id) {
      if (id !== RESOLVED_VIRTUAL_ID) return undefined;
      const bundle = createSkillsBundle(canonicalRoot);
      for (const files of bundle.filesBySkill.values()) {
        for (const file of files) this.addWatchFile(file.fullPath);
      }
      return `const manifest = ${JSON.stringify(bundle.manifest)};\nexport default manifest;\n`;
    },
    configureServer(server) {
      server.watcher.add(canonicalRoot);
    },
    hotUpdate(context) {
      if (!isManifestSource(context.file, canonicalRoot)) return undefined;
      const module = this.environment.moduleGraph.getModuleById(RESOLVED_VIRTUAL_ID);
      if (!module) return [];
      this.environment.moduleGraph.invalidateModule(module);
      // Refresh the server cache for the next page load without replacing the
      // active page's manifest or propagating into a running Agent's host.
      return [];
    },
  };
}

function defaultSkillsRoot() {
  return basename(moduleDirectory) === 'dist'
    ? join(moduleDirectory, 'skills')
    : resolveCanonicalSkillsRoot();
}

function isManifestSource(file, sourceRoot) {
  const relativePath = relative(sourceRoot, resolve(file)).replaceAll('\\', '/');
  if (
    relativePath === '' ||
    relativePath === '..' ||
    relativePath.startsWith('../') ||
    relativePath.startsWith('/')
  ) {
    return false;
  }
  const [skillName, ...skillPath] = relativePath.split('/');
  return SKILL_NAMES.includes(skillName) && isBundledSkillPath(skillPath.join('/'));
}
