import type { Plugin } from 'vite';

export interface LocodeSkillsManifestPluginOptions {
  sourceRoot?: string;
}

export declare const LOCODE_SKILLS_MANIFEST_VIRTUAL_ID: 'virtual:locode-skills-manifest';

export declare function locodeSkillsManifestPlugin(
  options?: LocodeSkillsManifestPluginOptions,
): Plugin;
