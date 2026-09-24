import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import { canBindPort } from './preview-web-port-utils.mjs';

const run = promisify(execFile);

export function isWorkspaceVite(processInfo, workspaceRoot, app = 'preview') {
  const normalize = (value) => value.replaceAll('\\', '/').toLowerCase();
  if (!/^node(?:\.exe)?$/i.test(path.win32.basename(processInfo.name ?? ''))) return false;
  const args = (processInfo.commandLine ?? '').match(/"[^"]*"|'[^']*'|\S+/g) ?? [];
  const entry = args[1]?.replace(/^["']|["']$/g, '');
  return (
    entry !== undefined &&
    normalize(entry) ===
      normalize(path.join(workspaceRoot, 'apps', app, 'node_modules/vite/bin/vite.js'))
  );
}

async function getListeners(port) {
  if (process.platform === 'win32') {
    const { stdout } = await run(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `$ErrorActionPreference = 'Stop'; ` +
          `$owners = @(Get-NetTCPConnection -State Listen -ErrorAction Stop | ` +
          `Where-Object { $_.LocalPort -eq ${port} } | Select-Object -ExpandProperty OwningProcess -Unique); ` +
          `@($owners | ForEach-Object { Get-CimInstance Win32_Process -Filter "ProcessId = $_" } | ` +
          `Select-Object @{n='pid';e={$_.ProcessId}}, @{n='name';e={$_.Name}}, ` +
          `@{n='commandLine';e={$_.CommandLine}}) | ConvertTo-Json -Compress`,
      ],
      { timeout: 10000 },
    );
    const result = JSON.parse(stdout.trim() || '[]');
    return Array.isArray(result) ? result : [result];
  }
  let stdout;
  try {
    ({ stdout } = await run('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-t']));
  } catch (error) {
    if (error.code === 1 && !error.stdout?.trim() && !error.stderr?.trim()) return [];
    throw error;
  }
  return Promise.all(
    [...new Set(stdout.trim().split(/\s+/).filter(Boolean))].map(async (pid) => {
      const { stdout: commandLine } = await run('ps', ['-p', pid, '-o', 'args=']);
      const { stdout: name } = await run('ps', ['-p', pid, '-o', 'comm=']);
      return {
        pid: Number(pid),
        name: path.basename(name.trim()),
        commandLine: commandLine.trim(),
      };
    }),
  );
}

export async function releaseWorkspaceVitePort(
  port,
  workspaceRoot,
  log = console.log,
  app = 'preview',
) {
  if (!['preview', 'applications'].includes(app)) throw new Error('Unknown Vite application.');
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid preview port.');
  if (await canBindPort(port)) return;
  const listeners = await getListeners(port);
  if (!listeners.length) {
    if (await canBindPort(port)) return;
    throw new Error(`Cannot identify the process listening on ${app} port ${port}.`);
  }
  // Validate every listener before stopping any process, including IPv4/IPv6 listeners.
  if (listeners.some((info) => !isWorkspaceVite(info, workspaceRoot, app))) {
    throw new Error(
      `${app} port ${port} is occupied by another program; stop it manually. ` +
        `Only this workspace's ${app} Vite server can be stopped automatically.`,
    );
  }
  for (const info of listeners) {
    log(`[preview:web] Stopping old ${app} server on port ${port} (PID ${info.pid}).`);
    if (process.platform === 'win32') {
      await run('taskkill', ['/PID', String(info.pid), '/T', '/F'], { timeout: 10000 });
    } else {
      process.kill(info.pid, 'SIGTERM');
    }
  }
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (await canBindPort(port)) return;
    await delay(100);
  }
  throw new Error(`${app} port ${port} was not released; startup cancelled.`);
}
