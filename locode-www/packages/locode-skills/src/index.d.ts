// Type declarations for src/index.mjs — bundled Locode Skill 安装/巡检工具的公共 API。

/** 受支持的 Skill 客户端（不含聚合值 `'all'`）。 */
export type KnownClient = 'codex' | 'opencode' | 'claude-code';

/** Skill 客户端标识；inspect/install/remove 还接受聚合值 `'all'` 以一次操作全部客户端。 */
export type SkillClient = KnownClient | 'all';

/** 单个 Locode Skill 的清单描述项。 */
export interface Skill {
  name: string;
  entry: string;
  description: string;
  resourceUri: string;
  digest: string;
}

/** skills-manifest.json 的结构。 */
export interface SkillManifest {
  schemaVersion: number;
  bundleVersion: string;
  skills: Skill[];
  routing?: Record<string, string[]>;
}

export const BUNDLE_VERSION: string;
export const SKILL_NAMES: readonly string[];
export const CLIENT_TARGETS: Record<KnownClient, string>;

export function resolveBundledSkillsRoot(): string;
export function loadManifest(): SkillManifest;
export function readSkillFile(skillName: string, requestedPath?: string): string;
export function listSkills(): Skill[];
export function getRouting(): Record<string, string[]>;
export function computeDirectoryDigest(root: string): Promise<string>;

/** inspectInstallation 返回的、某个客户端下单个 skill 的安装状态。 */
export interface InstalledSkill {
  name: string;
  present: boolean;
  digest?: string;
  current: boolean;
  path: string;
}

/** 与官方 Locode Skill 同名的冲突目录。 */
export interface SkillConflict {
  name: string;
  path: string;
}

export interface InspectResult {
  [key: string]: unknown;
  client: string;
  target?: string;
  bundleVersion?: string;
  installed?: InstalledSkill[];
  conflicts?: SkillConflict[];
  /** 仅当 client === 'all' 时存在。 */
  results?: InspectResult[];
  ok: boolean;
}

export function inspectInstallation(options?: {
  client?: string;
  home?: string;
  cwd?: string;
}): Promise<InspectResult>;

/** installSkills 中计划执行的拷贝动作。 */
export interface InstallAction {
  name: string;
  source: string;
  destination: string;
}

export interface InstallResult {
  client: string;
  target?: string;
  bundleVersion?: string;
  actions: InstallAction[];
  dryRun: boolean;
  /** 仅当 client === 'all' 时存在。 */
  results?: InstallResult[];
}

export function installSkills(options?: {
  client?: string;
  migrateKnownLegacy?: boolean;
  home?: string;
  cwd?: string;
  dryRun?: boolean;
}): Promise<InstallResult>;

export interface RemoveResult {
  client: string;
  target: string;
  removed: string[];
  /** 仅当 client === 'all' 时存在。 */
  results?: RemoveResult[];
}

export function removeSkills(options?: { client?: string; home?: string }): Promise<RemoveResult>;

export function targetForClient(client: KnownClient, home?: string): string;
