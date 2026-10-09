export function resolveLocodeDevEnvFile(rootDir?: string): string;

export function readLocodeDevEnv(rootDir?: string): Record<string, string | undefined>;

export function resolveLocodeServiceOrigin(
  env: Record<string, string | undefined>,
  port: number,
): string;

export type LocodeApiPreset = 'local' | 'localhost' | 'yang' | 'company-ip' | 'company-cloud';
export type LocodeApiRewritePrefix = '/apis' | '/api';

export const LOCODE_API_PRESETS: readonly {
  preset: LocodeApiPreset;
  targetKey?: string;
  rewritePrefix: LocodeApiRewritePrefix;
}[];

export function normalizeLocodeApiPreset(value?: string): LocodeApiPreset | undefined;
export function extractLocodeApiPreset(argv: readonly string[]): {
  preset?: LocodeApiPreset;
  passthrough: string[];
};
export function resolveLocodeApiConfig(
  env: Record<string, string | undefined>,
  options?: { preset?: LocodeApiPreset; port?: number },
): { preset: LocodeApiPreset; target: string; rewritePrefix: LocodeApiRewritePrefix };
