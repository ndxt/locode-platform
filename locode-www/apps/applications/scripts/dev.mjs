import { execSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  isApplicationsRuntime,
  resolveApplicationsPort,
} from '../../../scripts/applications-runtime-port-utils.mjs';
import { canBindPort } from '../../../scripts/preview-web-port-utils.mjs';
import {
  extractLocodeApiPreset,
  readLocodeDevEnv,
  resolveLocodeApiConfig,
} from '../../../scripts/locode-dev-config.mjs';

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
  const devEnv = readLocodeDevEnv();
  const { preset, passthrough } = extractLocodeApiPreset(getForwardedArgs(process.argv.slice(2)));
  const cliApiConfig = preset ? resolveLocodeApiConfig(devEnv, { preset }) : undefined;
  const port = resolveApplicationsPort(devEnv);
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
  const child = spawn(viteInvocation.command, [...viteInvocation.args, ...passthrough], {
    env: {
      ...devEnv,
      APPLICATIONS_PORT: String(port),
      ...(cliApiConfig
        ? {
            LOCODE_API_PRESET: cliApiConfig.preset,
            LOCODE_API_TARGET: cliApiConfig.target,
            LOCODE_API_REWRITE_PREFIX: cliApiConfig.rewritePrefix,
          }
        : {}),
    },
    stdio: 'inherit',
  });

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

  // Windows 下强杀本进程不会连带结束子进程，收到终止信号时主动杀掉 vite 进程树，
  // 避免端口被孤儿进程占用（残留进程可用 `pnpm dev:stop` 清理）。
  function killChildTree() {
    if (!child.pid || child.exitCode !== null || child.signalCode !== null) {
      return;
    }
    try {
      if (process.platform === 'win32') {
        execSync(`taskkill /PID ${child.pid} /T /F`, { stdio: 'ignore' });
      } else {
        child.kill('SIGTERM');
      }
    } catch {
      // 子进程已退出时 taskkill 会失败，忽略即可。
    }
  }

  process.on('SIGINT', () => {
    killChildTree();
  });
  process.on('SIGTERM', () => {
    killChildTree();
  });
  process.on('exit', killChildTree);
}

main().catch((error) => {
  console.error('Failed to prepare applications dev server.', error);
  process.exit(1);
});
