#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const srcEntry = resolve(packageRoot, 'src/server.ts');
process.env.LOCODE_MCP_SKILLS_DIR ||= resolve(packageRoot, '../../../../skills');

function hasLocalTsxLoader() {
  try {
    createRequire(pathToFileURL(`${packageRoot}/package.json`)).resolve('tsx');
    return true;
  } catch {
    return false;
  }
}

if (existsSync(srcEntry) && hasLocalTsxLoader()) {
  const child = spawn(
    process.execPath,
    [
      '--import',
      'tsx',
      '--eval',
      `import(${JSON.stringify(pathToFileURL(srcEntry).href)}).then((module) => module.startStdioServer())`,
    ],
    {
      cwd: packageRoot,
      env: process.env,
      stdio: 'inherit',
    },
  );

  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => {
      child.kill(signal);
    });
  }

  child.on('exit', (code, signal) => {
    process.exit(code ?? (signal ? 1 : 0));
  });
} else {
  const { startStdioServer } = await import('../dist/server.js');
  await startStdioServer();
}
