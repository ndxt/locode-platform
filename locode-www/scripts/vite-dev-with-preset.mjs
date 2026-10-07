// 通用 vite dev 启动器：先拦截后端预设参数（-local / -yang / -company-ip ...），
// 设置 LOCODE_API_PRESET 后再启动 vite，其余参数原样透传。
// 需在应用目录下运行（pnpm run dev 会自动将 cwd 设为应用目录）。
import { execSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  extractLocodeApiPreset,
  readLocodeDevEnv,
  resolveLocodeApiConfig,
} from './locode-dev-config.mjs';

function getForwardedArgs(argv) {
  return argv[0] === '--' ? argv.slice(1) : argv;
}

function resolveViteBin() {
  // 相对当前应用目录直查 vite 入口（exports 字段会拦截 require.resolve 的子路径解析）。
  const viteBin = path.resolve(process.cwd(), 'node_modules/vite/bin/vite.js');
  return fs.existsSync(viteBin) ? viteBin : undefined;
}

const { preset, passthrough } = extractLocodeApiPreset(getForwardedArgs(process.argv.slice(2)));
const devEnv = readLocodeDevEnv();
const cliApiConfig = preset ? resolveLocodeApiConfig(devEnv, { preset }) : undefined;

const viteBin = resolveViteBin();
const command = viteBin ? process.execPath : process.platform === 'win32' ? 'vite.cmd' : 'vite';
const args = [...(viteBin ? [viteBin] : []), ...passthrough];

if (preset) {
  console.log(`[vite-dev] Locode API preset from cli: ${preset}`);
}

const child = spawn(command, args, {
  env: {
    ...devEnv,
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
  console.error('Failed to start vite dev server.', error);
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
