export interface SkillSourceFile {
  fullPath: string;
  relativePath: string;
  content: Buffer;
}

export interface SkillManifestEntry {
  name: string;
  entry: string;
  description: string;
  resourceUri: string;
  digest: string;
}

export interface SkillsManifest {
  schemaVersion: 1;
  bundleVersion: string;
  skills: SkillManifestEntry[];
  routing: Record<string, string[]>;
}

export interface SkillsBundle {
  manifest: SkillsManifest;
  filesBySkill: Map<string, SkillSourceFile[]>;
}

export declare const BUNDLE_VERSION: string;
export declare const SKILL_NAMES: readonly string[];
export declare const SKILL_ROUTING: Readonly<Record<string, readonly string[]>>;

export declare function resolveCanonicalSkillsRoot(): string;
export declare function isBundledSkillPath(
  relativePath: string,
  options?: { directory?: boolean },
): boolean;
export declare function readSkillSourceFiles(skillRoot: string): SkillSourceFile[];
export declare function normalizeLineEndings(buffer: Buffer | string): Buffer;
export declare function digestSkillFiles(files: SkillSourceFile[]): string;
export declare function computeDirectoryDigestSync(root: string): string;
export declare function computeLegacyDirectoryDigestSync(root: string): string;
export declare function createSkillsBundle(sourceRoot?: string): SkillsBundle;
export declare function createSkillsManifest(sourceRoot?: string): SkillsManifest;
export declare function serializeSkillsManifest(manifest: SkillsManifest): string;
export declare function writeSkillsBundle(bundle: SkillsBundle, targetRoot: string): void;
export declare function writeSkillFiles(files: SkillSourceFile[], targetRoot: string): void;
