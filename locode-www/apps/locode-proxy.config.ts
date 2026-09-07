import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

type LocodeApiPreset = 'local' | 'localhost' | 'yang' | 'company-ip' | 'company-cloud';
type LocodeApiRewritePrefix = '/apis' | '/api';

interface LocodeApiPresetConfig {
  target: string;
  rewritePrefix: LocodeApiRewritePrefix;
}

interface CreateLocodeApiProxyOptions {
  appName: string;
  appRoot: string;
  command?: 'build' | 'serve';
  mode: string;
}

interface LocodeApiProxyOptions {
  target: string;
  changeOrigin: true;
  ws: true;
  rewrite: (proxyPath: string) => string;
}

const APPS_DIR = path.dirname(fileURLToPath(import.meta.url));
const WORKSPACE_ROOT = path.resolve(APPS_DIR, '..');
// 默认对接本机 locode-background-apis；可用启动参数切换：dev -yang / dev -company-ip ...
const DEFAULT_PRESET: LocodeApiPreset = 'local';

const LOCODE_API_PRESETS: Record<LocodeApiPreset, LocodeApiPresetConfig> = {
  // 本机后端
  local: {
    target: 'http://192.168.137.10:8080',
    rewritePrefix: '/apis',
  },
  localhost: {
    target: 'http://localhost:8080',
    rewritePrefix: '/apis',
  },
  yang: {
    target: 'http://192.168.133.23:8080',
    rewritePrefix: '/apis',
  },
  'company-ip': {
    target: 'http://192.168.134.250:30659',
    rewritePrefix: '/apis',
  },
  'company-cloud': {
    target: 'https://cloud.centit.com/locode/v2',
    rewritePrefix: '/api',
  },
};

function isLocodeApiPreset(value: string): value is LocodeApiPreset {
  return Object.prototype.hasOwnProperty.call(LOCODE_API_PRESETS, value);
}

function parseEnvValue(rawValue: string): string {
  const value = rawValue.trim();
  const quote = value[0];
  if ((quote === '"' || quote === "'") && value.length >= 2 && value[value.length - 1] === quote) {
    return value.slice(1, -1);
  }
  return value.replace(/\s+#.*$/, '').trim();
}

function readEnvFile(filePath: string): Record<string, string> {
  if (!fs.existsSync(filePath)) {
    return {};
  }
  const env: Record<string, string> = {};
  const contents = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of contents.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) {
      continue;
    }
    const normalizedLine = line.startsWith('export ') ? line.slice('export '.length).trim() : line;
    const separatorIndex = normalizedLine.indexOf('=');
    if (separatorIndex <= 0) {
      continue;
    }
    const key = normalizedLine.slice(0, separatorIndex).trim();
    if (!key) {
      continue;
    }
    env[key] = parseEnvValue(normalizedLine.slice(separatorIndex + 1));
  }
  return env;
}

function readEnvFiles(root: string, mode: string): Record<string, string> {
  return {
    ...readEnvFile(path.resolve(root, '.env')),
    ...readEnvFile(path.resolve(root, '.env.local')),
    ...readEnvFile(path.resolve(root, `.env.${mode}`)),
    ...readEnvFile(path.resolve(root, `.env.${mode}.local`)),
  };
}

function readLocodeProxyEnv(mode: string, appRoot: string): Record<string, string | undefined> {
  return {
    ...readEnvFiles(WORKSPACE_ROOT, mode),
    ...readEnvFiles(appRoot, mode),
    ...process.env,
  };
}

function normalizePreset(value: string | undefined): LocodeApiPreset {
  const preset = value?.trim();
  return preset && isLocodeApiPreset(preset) ? preset : DEFAULT_PRESET;
}

// 从启动参数中解析预设：`vite -yang`、`pnpm dev -- -company-cloud` 均可。
// 只匹配带 `-`/`--` 前缀且恰好是预设名的参数，避免误吞 vite 自身的选项。
function resolvePresetFromCli(argv: readonly string[]): LocodeApiPreset | undefined {
  for (const arg of argv) {
    const presetName = arg.replace(/^-+/, '');
    if (presetName !== arg && isLocodeApiPreset(presetName)) {
      return presetName;
    }
  }
  return undefined;
}

function normalizeRewritePrefix(value: string | undefined): LocodeApiRewritePrefix | undefined {
  const prefix = value?.trim();
  return prefix === '/apis' || prefix === '/api' ? prefix : undefined;
}

function normalizeTarget(value: string): string {
  return value.trim().replace(/\/+$/, '');
}

function firstNonBlank(...values: Array<string | undefined>): string | undefined {
  return values.find((value) => Boolean(value?.trim()))?.trim();
}

function isCompanyCloudTarget(target: string): boolean {
  return normalizeTarget(target) === LOCODE_API_PRESETS['company-cloud'].target;
}

export function createLocodeApiProxy({
  appName,
  appRoot,
  command,
  mode,
}: CreateLocodeApiProxyOptions): LocodeApiProxyOptions {
  const env = readLocodeProxyEnv(mode, appRoot);
  // 优先级：启动参数（如 dev -yang）> 环境变量 LOCODE_API_PRESET > 默认本机。
  const cliPreset = resolvePresetFromCli(process.argv);
  const presetName = cliPreset ?? normalizePreset(env.LOCODE_API_PRESET);
  const preset = LOCODE_API_PRESETS[presetName];
  const target = normalizeTarget(
    firstNonBlank(env.LOCODE_API_TARGET, env.WEB_API_ORIGIN) ?? preset.target,
  );
  const rewritePrefix =
    normalizeRewritePrefix(env.LOCODE_API_REWRITE_PREFIX) ||
    (isCompanyCloudTarget(target) ? '/api' : preset.rewritePrefix);

  if (command === 'serve') {
    console.log(
      `[${appName}] Locode API proxy: preset=${presetName}${cliPreset ? ' (cli)' : ''}, target=${target}, rewrite /apis/locode -> ${rewritePrefix}`,
    );
  }

  return {
    target,
    changeOrigin: true,
    ws: true,
    rewrite: (proxyPath) => proxyPath.replace(/^\/apis\/locode/, rewritePrefix),
  };
}
