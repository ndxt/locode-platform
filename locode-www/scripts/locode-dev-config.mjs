import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const workspaceRoot = fileURLToPath(new URL('../', import.meta.url));

function parseEnvValue(rawValue) {
  const value = rawValue.trim();
  if (value.startsWith('"')) {
    const end = findClosingQuote(value, '"');
    const body = end === -1 ? value.slice(1) : value.slice(1, end);
    return body
      .replace(/\\n/g, '\n')
      .replace(/\\r/g, '\r')
      .replace(/\\t/g, '\t')
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, '\\');
  }
  if (value.startsWith("'")) {
    const end = findClosingQuote(value, "'");
    return end === -1 ? value.slice(1) : value.slice(1, end);
  }
  const commentIndex = value.indexOf(' #');
  return (commentIndex === -1 ? value : value.slice(0, commentIndex)).trim();
}

function findClosingQuote(value, quote) {
  let backslashes = 0;
  for (let index = 1; index < value.length; index += 1) {
    const character = value[index];
    if (character === quote && (quote === "'" || backslashes % 2 === 0)) return index;
    backslashes = character === '\\' ? backslashes + 1 : 0;
  }
  return -1;
}

function readEnvFile(envFile) {
  if (!fs.existsSync(envFile)) return {};
  const env = {};
  for (const rawLine of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const normalized = line.startsWith('export ') ? line.slice('export '.length).trim() : line;
    const separatorIndex = normalized.indexOf('=');
    if (separatorIndex <= 0) continue;
    const key = normalized.slice(0, separatorIndex).trim();
    if (!/^[A-Za-z_][A-Za-z_0-9]*$/.test(key)) continue;
    env[key] = parseEnvValue(normalized.slice(separatorIndex + 1));
  }
  return env;
}

export function resolveLocodeDevEnvFile(rootDir = workspaceRoot) {
  return path.resolve(rootDir, '.env.local');
}

export function readLocodeDevEnv(rootDir = workspaceRoot) {
  return { ...readEnvFile(resolveLocodeDevEnvFile(rootDir)), ...process.env };
}

export function resolveLocodeServiceOrigin(env, port) {
  const host = env.LOCODE_DEV_HOST?.trim() || 'localhost';
  return `http://${host}:${port}`;
}

export const LOCODE_API_PRESETS = Object.freeze([
  { preset: 'localhost', rewritePrefix: '/apis' },
  { preset: 'local', targetKey: 'LOCODE_API_LOCAL_TARGET', rewritePrefix: '/apis' },
  { preset: 'yang', targetKey: 'LOCODE_API_YANG_TARGET', rewritePrefix: '/apis' },
  { preset: 'company-ip', targetKey: 'LOCODE_API_COMPANY_IP_TARGET', rewritePrefix: '/apis' },
  { preset: 'company-cloud', targetKey: 'LOCODE_API_COMPANY_CLOUD_TARGET', rewritePrefix: '/api' },
]);

export function normalizeLocodeApiPreset(value) {
  const normalized = value?.trim();
  const preset = LOCODE_API_PRESETS.find((entry) => entry.preset === normalized);
  if (preset) return preset.preset;
  if (/^[0-4]$/.test(normalized ?? '')) return LOCODE_API_PRESETS[Number(normalized)].preset;
  return undefined;
}

export function extractLocodeApiPreset(argv) {
  const passthrough = [];
  let preset;
  for (const arg of argv) {
    const match = /^--?([A-Za-z0-9-]+)$/.exec(arg);
    const candidate = match && LOCODE_API_PRESETS.find((entry) => entry.preset === match[1]);
    if (candidate) {
      preset = candidate.preset;
    } else {
      passthrough.push(arg);
    }
  }
  return { preset, passthrough };
}

function normalizeApiTarget(value) {
  return value.trim().replace(/\/+$/, '');
}

function resolveApiPort(value, key) {
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid ${key}; expected an integer between 1 and 65535.`);
  }
  return port;
}

export function resolveLocodeApiConfig(env, options = {}) {
  const selected = options.preset ?? (env.LOCODE_API_PRESET?.trim() || 'local');
  const preset = normalizeLocodeApiPreset(selected);
  if (!preset) throw new Error(`Unknown LOCODE_API_PRESET "${selected}".`);
  const entry = LOCODE_API_PRESETS.find((candidate) => candidate.preset === preset);
  const cliSelection = options.preset !== undefined;
  let target;

  if (options.port !== undefined) {
    if (preset !== 'localhost') {
      throw new Error('The -p/--port option is only valid with the localhost target (-t 0).');
    }
    target = resolveLocodeServiceOrigin(env, resolveApiPort(options.port, '-p/--port'));
  } else {
    target = !cliSelection && env.LOCODE_API_TARGET?.trim();
    target ||= entry.targetKey && env[entry.targetKey]?.trim();
    if (!target && (preset === 'local' || preset === 'localhost')) {
      const port = env.LOCODE_API_PORT?.trim()
        ? resolveApiPort(env.LOCODE_API_PORT, 'LOCODE_API_PORT')
        : 8080;
      target = resolveLocodeServiceOrigin(env, port);
    }
    if (!target) {
      throw new Error(`Set ${entry.targetKey} in locode-www/.env.local for the ${preset} preset.`);
    }
  }

  target = normalizeApiTarget(target);
  const explicitRewrite = !cliSelection && env.LOCODE_API_REWRITE_PREFIX?.trim();
  if (explicitRewrite && explicitRewrite !== '/apis' && explicitRewrite !== '/api') {
    throw new Error('Invalid LOCODE_API_REWRITE_PREFIX; expected /apis or /api.');
  }
  const cloudTarget = env.LOCODE_API_COMPANY_CLOUD_TARGET?.trim();
  const rewritePrefix =
    explicitRewrite ||
    (!cliSelection && cloudTarget && target === normalizeApiTarget(cloudTarget)
      ? '/api'
      : entry.rewritePrefix);
  return { preset, target, rewritePrefix };
}
