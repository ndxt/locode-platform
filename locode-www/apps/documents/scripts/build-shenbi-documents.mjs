import { spawnSync } from 'node:child_process';

const pnpmEntry = process.env.npm_execpath;
const command = pnpmEntry ? process.execPath : process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';
const args = pnpmEntry ? [pnpmEntry, 'run', 'build'] : ['run', 'build'];

const result = spawnSync(command, args, {
  stdio: 'inherit',
  env: {
    ...process.env,
    VITEPRESS_BASE: '/locode/shenbi/documents/',
  },
});

if (result.error) {
  console.error(result.error);
  process.exit(1);
}

process.exit(result.status ?? 1);
