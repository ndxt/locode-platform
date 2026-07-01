import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_APPLICATIONS_PORT = 8888;
const __dirname = path.dirname(fileURLToPath(import.meta.url));

function resolvePort(value, fallback = DEFAULT_APPLICATIONS_PORT) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 && parsed <= 65535 ? parsed : fallback;
}

function resolveApplicationsPort() {
  return resolvePort(process.env.APPLICATIONS_PORT ?? process.env.VITE_APPLICATIONS_PORT);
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
      env: process.env,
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
