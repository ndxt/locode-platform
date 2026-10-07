import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { releaseWorkspaceVitePort } from './preview-web-cleanup.mjs';
import { resolveApplicationsPort } from './applications-runtime-port-utils.mjs';
import { canBindPort, resolvePort } from './preview-web-port-utils.mjs';
import {
  LOCODE_API_PRESETS,
  normalizeLocodeApiPreset,
  readLocodeDevEnv,
  resolveLocodeApiConfig,
} from './locode-dev-config.mjs';

function findOnPath(fileNames) {
  const pathValue = process.env.PATH || process.env.Path || process.env.path || '';
  for (const directory of pathValue.split(path.delimiter)) {
    if (!directory) {
      continue;
    }
    for (const fileName of fileNames) {
      const candidate = path.resolve(directory, fileName);
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    }
  }
  return undefined;
}

function resolvePnpmInvocation(args) {
  const npmExecPath = process.env.npm_execpath;
  if (npmExecPath && /\.(?:cjs|js|mjs)$/i.test(npmExecPath) && fs.existsSync(npmExecPath)) {
    return { command: process.execPath, args: [npmExecPath, ...args] };
  }

  if (process.platform === 'win32') {
    const pnpmShim = findOnPath(['pnpm.cmd', 'pnpm.ps1', 'pnpm']);
    if (pnpmShim) {
      const pnpmEntry = path.resolve(path.dirname(pnpmShim), 'node_modules/pnpm/bin/pnpm.mjs');
      if (fs.existsSync(pnpmEntry)) {
        return { command: process.execPath, args: [pnpmEntry, ...args] };
      }
    }
  }

  return { command: 'pnpm', args };
}

function printHelp(env) {
  const targets = LOCODE_API_PRESETS.map((entry, index) => {
    let target = entry.targetKey && env[entry.targetKey]?.trim();
    if (!target && (entry.preset === 'localhost' || entry.preset === 'local')) {
      try {
        target = resolveLocodeApiConfig(env, { preset: entry.preset }).target;
      } catch {
        target = 'LOCODE_DEV_HOST + LOCODE_API_PORT';
      }
    }
    return `  ${index}, ${entry.preset.padEnd(14)} ${target || entry.targetKey}`;
  }).join('\n');
  console.log(`Usage: pnpm preview:web [-t target] [-p port]

Targets:
${targets}

Options:
  -p, --port <port>  Override LOCODE_API_PORT (default 8080);
                     only valid with the localhost target.
`);
}

function parseArgs(argv) {
  const passThroughArgs = [];
  let target;
  let port;

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '-h' || arg === '--help') {
      return { help: true, passThroughArgs, target, port };
    }
    if (arg === '-t' || arg === '--target') {
      target = argv[index + 1];
      index += 1;
      continue;
    }
    if (arg.startsWith('-t=')) {
      target = arg.slice('-t='.length);
      continue;
    }
    if (arg.startsWith('--target=')) {
      target = arg.slice('--target='.length);
      continue;
    }
    if (arg === '-p' || arg === '--port') {
      port = argv[index + 1];
      index += 1;
      continue;
    }
    if (arg.startsWith('-p=')) {
      port = arg.slice('-p='.length);
      continue;
    }
    if (arg.startsWith('--port=')) {
      port = arg.slice('--port='.length);
      continue;
    }
    passThroughArgs.push(arg);
  }

  return { help: false, passThroughArgs, target, port };
}

const options = parseArgs(process.argv.slice(2));
const devEnv = readLocodeDevEnv();

if (options.help) {
  printHelp(devEnv);
  process.exit(0);
}

const normalizedTarget = options.target?.trim();
const preset = normalizeLocodeApiPreset(normalizedTarget);

if (normalizedTarget && !preset) {
  console.error(`Unknown Locode API target "${normalizedTarget}".`);
  printHelp(devEnv);
  process.exit(1);
}

const normalizedPort = options.port?.trim();
let port;

if (normalizedPort) {
  if (preset !== 'localhost') {
    console.error('The -p/--port option is only valid with the localhost target (-t 0).');
    printHelp(devEnv);
    process.exit(1);
  }
  port = Number(normalizedPort);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error(`Invalid port "${normalizedPort}"; expected an integer between 1 and 65535.`);
    printHelp(devEnv);
    process.exit(1);
  }
}

let apiConfig;
try {
  apiConfig = resolveLocodeApiConfig(devEnv, { preset, port });
} catch (error) {
  console.error(`[preview:web] ${error.message}`);
  process.exit(1);
}
if (preset) {
  console.log(`[preview:web] LOCODE_API_PRESET=${preset} (${apiConfig.target})`);
}

const webApiPort = resolvePort(devEnv.WEB_API_PORT ?? devEnv.PORT, 3100);
const applicationsPort = resolveApplicationsPort(devEnv);
const previewPort = resolvePort(devEnv.PREVIEW_PORT ?? devEnv.VITE_PREVIEW_PORT, 5173);
try {
  const workspaceRoot = fileURLToPath(new URL('..', import.meta.url));
  await releaseWorkspaceVitePort(previewPort, workspaceRoot);
  await releaseWorkspaceVitePort(applicationsPort, workspaceRoot, console.log, 'applications');
} catch (error) {
  console.error(`[preview:web] ${error.message}`);
  process.exit(1);
}
const shouldStartWebApi = await canBindPort(webApiPort);

if (!shouldStartWebApi) {
  console.log(`[preview:web] Reusing existing web-api on port ${webApiPort}; skip start.`);
}

const pnpmArgs = [
  '--filter',
  '@shenbi/preview',
  ...(shouldStartWebApi ? ['--filter', '@local/claude-code-agent-web-api'] : []),
  '--filter',
  '@shenbi/applications',
  '--parallel',
  'dev',
  ...options.passThroughArgs,
];

const pnpmInvocation = resolvePnpmInvocation(pnpmArgs);
let child;
try {
  child = spawn(pnpmInvocation.command, pnpmInvocation.args, {
    env: {
      ...devEnv,
      APPLICATIONS_PORT: String(applicationsPort),
      PREVIEW_PORT: String(previewPort),
      ...(preset
        ? {
            LOCODE_API_PRESET: apiConfig.preset,
            LOCODE_API_TARGET: apiConfig.target,
            LOCODE_API_REWRITE_PREFIX: apiConfig.rewritePrefix,
          }
        : {}),
    },
    stdio: 'inherit',
  });
} catch (error) {
  console.error('Failed to start pnpm.', error);
  process.exit(1);
}

child.on('error', (error) => {
  console.error('Failed to start pnpm.', error);
  process.exit(1);
});

child.on('exit', (code, signal) => {
  if (signal) {
    process.exit(1);
    return;
  }
  process.exit(code ?? 0);
});
