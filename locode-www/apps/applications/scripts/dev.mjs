import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  isApplicationsRuntime,
  resolveApplicationsPort,
} from '../../../scripts/applications-runtime-port-utils.mjs';
import { canBindPort } from '../../../scripts/preview-web-port-utils.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function resolveViteInvocation() {
  const viteBin = path.resolve(__dirname, '../node_modules/vite/bin/vite.js');
  if (fs.existsSync(viteBin)) {
    return { command: process.execPath, args: [viteBin] };
  }

  return { command: process.platform === 'win32' ? 'vite.cmd' : 'vite', args: [] };
}

function getForwardedArgs(argv) {
  return argv[0] === '--' ? argv.slice(1) : argv;
}

async function main() {
  const port = resolveApplicationsPort();
  const shouldStart = await canBindPort(port);

  if (!shouldStart) {
    if (!(await isApplicationsRuntime(port))) {
      throw new Error(
        `Port ${port} is occupied by another service. Set APPLICATIONS_PORT to an available port.`,
      );
    }
    console.log(
      `[applications] Reusing existing applications runtime on port ${port}; skip start.`,
    );
    return;
  }

  const viteInvocation = resolveViteInvocation();
  const child = spawn(
    viteInvocation.command,
    [...viteInvocation.args, ...getForwardedArgs(process.argv.slice(2))],
    {
      env: {
        ...process.env,
        APPLICATIONS_PORT: String(port),
      },
      stdio: 'inherit',
    },
  );

  child.on('error', (error) => {
    console.error('Failed to start applications dev server.', error);
    process.exit(1);
  });

  child.on('exit', (code, signal) => {
    if (signal) {
      process.exit(1);
      return;
    }
    process.exit(code ?? 0);
  });
}

main().catch((error) => {
  console.error('Failed to prepare applications dev server.', error);
  process.exit(1);
});
