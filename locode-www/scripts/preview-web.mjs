import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';

const TARGET_PRESETS = {
  1: 'local',
  2: 'yang',
  3: 'company-ip',
  4: 'company-cloud',
  local: 'local',
  yang: 'yang',
  'company-ip': 'company-ip',
  'company-cloud': 'company-cloud',
};

const TARGET_LABELS = {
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
  console.log(`Usage: pnpm preview:web [-t target]

Targets:
  1, local          ${TARGET_LABELS.local}
  2, yang           ${TARGET_LABELS.yang}
  3, company-ip     ${TARGET_LABELS['company-ip']}
  4, company-cloud  ${TARGET_LABELS['company-cloud']}
`);
}

function parseArgs(argv) {
  const passThroughArgs = [];
  let target;

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '-h' || arg === '--help') {
      return { help: true, passThroughArgs, target };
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
    passThroughArgs.push(arg);
  }

  return { help: false, passThroughArgs, target };
}

function resolvePort(value, fallback) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 && parsed <= 65535 ? parsed : fallback;
}

function canBindPort(port) {
  const hosts = ['127.0.0.1', '::1'];
  return Promise.all(hosts.map((host) => canBindPortOnHost(port, host))).then((results) =>
    results.every(Boolean),
  );
}

function canBindPortOnHost(port, host) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once('error', (error) => {
      resolve(error?.code !== 'EADDRINUSE');
    });
    server.once('listening', () => {
      server.close(() => resolve(true));
    });
    server.listen({ port, host });
  });
}

async function findAvailablePort(startPort) {
  let port = startPort;
  while (!(await canBindPort(port))) {
    port += 1;
  }
  return port;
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

if (preset) {
  console.log(`[preview:web] LOCODE_API_PRESET=${preset} (${TARGET_LABELS[preset]})`);
}

const webApiPort = resolvePort(process.env.WEB_API_PORT ?? process.env.PORT, 3100);
const applicationsPort = resolvePort(
  process.env.APPLICATIONS_PORT ?? process.env.VITE_APPLICATIONS_PORT,
  8888,
);
const previewBasePort = resolvePort(
  process.env.PREVIEW_PORT ?? process.env.VITE_PREVIEW_PORT,
  5173,
);
const previewPort = await findAvailablePort(previewBasePort);
const shouldStartWebApi = await canBindPort(webApiPort);
const shouldStartApplications = await canBindPort(applicationsPort);

if (previewPort !== previewBasePort) {
  console.log(`[preview:web] Preview port ${previewBasePort} is in use; using ${previewPort}.`);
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
      PREVIEW_PORT: String(previewPort),
      ...(preset ? { LOCODE_API_PRESET: preset } : {}),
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
