import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { releasePreviewPort } from './preview-web-cleanup.mjs';
import {
  isApplicationsRuntime,
  resolveApplicationsPort,
} from './applications-runtime-port-utils.mjs';
import { canBindPort, resolvePort } from './preview-web-port-utils.mjs';

const TARGET_PRESETS = {
  0: 'localhost',
  1: 'local',
  2: 'yang',
  3: 'company-ip',
  4: 'company-cloud',
  localhost: 'localhost',
  local: 'local',
  yang: 'yang',
  'company-ip': 'company-ip',
  'company-cloud': 'company-cloud',
};

const TARGET_LABELS = {
  localhost: 'http://localhost:8080',
  local: 'http://192.168.137.10:8080',
  yang: 'http://192.168.133.23:8080',
  'company-ip': 'http://192.168.134.250:30659',
  'company-cloud': 'https://cloud.centit.com/locode/v2',
};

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

function printHelp() {
  console.log(`Usage: pnpm preview:web [-t target] [-p port]

Targets:
  0, localhost      ${TARGET_LABELS.localhost}
  1, local          ${TARGET_LABELS.local}
  2, yang           ${TARGET_LABELS.yang}
  3, company-ip     ${TARGET_LABELS['company-ip']}
  4, company-cloud  ${TARGET_LABELS['company-cloud']}

Options:
  -p, --port <port>  Localhost backend port override (default 8080);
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

if (options.help) {
  printHelp();
  process.exit(0);
}

const normalizedTarget = options.target?.trim();
const preset = normalizedTarget ? TARGET_PRESETS[normalizedTarget] : undefined;

if (normalizedTarget && !preset) {
  console.error(`Unknown Locode API target "${normalizedTarget}".`);
  printHelp();
  process.exit(1);
}

const normalizedPort = options.port?.trim();
let localhostTarget;

if (normalizedPort) {
  if (preset !== 'localhost') {
    console.error('The -p/--port option is only valid with the localhost target (-t 0).');
    printHelp();
    process.exit(1);
  }
  const port = Number(normalizedPort);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error(`Invalid port "${normalizedPort}"; expected an integer between 1 and 65535.`);
    printHelp();
    process.exit(1);
  }
  localhostTarget = `http://localhost:${port}`;
}

if (preset) {
  console.log(
    `[preview:web] LOCODE_API_PRESET=${preset} (${localhostTarget ?? TARGET_LABELS[preset]})`,
  );
}

const webApiPort = resolvePort(process.env.WEB_API_PORT ?? process.env.PORT, 3100);
const applicationsPort = resolveApplicationsPort();
const previewPort = resolvePort(
  process.env.PREVIEW_PORT ?? process.env.VITE_PREVIEW_PORT,
  5173,
);
try {
  await releasePreviewPort(previewPort, fileURLToPath(new URL('..', import.meta.url)));
} catch (error) {
  console.error(`[preview:web] ${error.message}`);
  process.exit(1);
}
const shouldStartWebApi = await canBindPort(webApiPort);
const shouldStartApplications = await canBindPort(applicationsPort);

if (!shouldStartApplications && !(await isApplicationsRuntime(applicationsPort))) {
  console.error(
    `[preview:web] Applications port ${applicationsPort} is occupied by another service. ` +
      'Set APPLICATIONS_PORT to an available port.',
  );
  process.exit(1);
}

if (!shouldStartWebApi) {
  console.log(`[preview:web] Reusing existing web-api on port ${webApiPort}; skip start.`);
}
if (!shouldStartApplications) {
  console.log(
    `[preview:web] Reusing existing applications runtime on port ${applicationsPort}; skip start.`,
  );
}

const pnpmArgs = [
  '--filter',
  '@shenbi/preview',
  ...(shouldStartWebApi ? ['--filter', '@local/claude-code-agent-web-api'] : []),
  ...(shouldStartApplications ? ['--filter', '@shenbi/applications'] : []),
  '--parallel',
  'dev',
  ...options.passThroughArgs,
];

const pnpmInvocation = resolvePnpmInvocation(pnpmArgs);
let child;
try {
  child = spawn(pnpmInvocation.command, pnpmInvocation.args, {
    env: {
      ...process.env,
      APPLICATIONS_PORT: String(applicationsPort),
      PREVIEW_PORT: String(previewPort),
      ...(preset ? { LOCODE_API_PRESET: preset } : {}),
      ...(localhostTarget ? { LOCODE_API_TARGET: localhostTarget } : {}),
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
