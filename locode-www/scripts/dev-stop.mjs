#!/usr/bin/env node
// 一键停止本地开发服务器：按端口查找监听进程并结束其进程树。
// 背景：Windows 下强杀 pnpm/bash 顶层进程时，内核不会通知子进程，vite 会成为
// 孤儿进程继续占用端口。本脚本用于事后清理这类残留进程。
//
// 用法：
//   pnpm dev:stop              # 清理默认端口：5173 5174 5175 8890 3100
//   pnpm dev:stop 5173 8890    # 只清理指定端口
import { execSync } from 'node:child_process';

const DEFAULT_PORTS = [5173, 5174, 5175, 8890, 3100];
const ports = process.argv.slice(2).map(Number).filter((port) => Number.isInteger(port) && port > 0);
const targetPorts = ports.length > 0 ? ports : DEFAULT_PORTS;

function findListenerPidsByPort(port) {
  const pids = new Set();
  if (process.platform === 'win32') {
    const output = execSync('netstat -ano', { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
    for (const line of output.split(/\r?\n/)) {
      // TCP    0.0.0.0:5173    0.0.0.0:0    LISTENING    33212
      const match = /^\s*TCP\s+\S+:(\d+)\s+\S+\s+LISTENING\s+(\d+)\s*$/.exec(line);
      if (match && Number(match[1]) === port) {
        pids.add(match[2]);
      }
    }
    return [...pids];
  }
  try {
    const output = execSync(`lsof -nP -iTCP:${port} -sTCP:LISTEN -t`, { encoding: 'utf8' });
    for (const pid of output.split(/\s+/)) {
      if (pid) {
        pids.add(pid);
      }
    }
  } catch {
    // lsof 在无监听时返回非零，视为无人占用。
  }
  return [...pids];
}

function isNodeProcess(pid) {
  if (process.platform !== 'win32') {
    return true;
  }
  try {
    const output = execSync(`tasklist /FI "PID eq ${pid}" /FO CSV /NH`, { encoding: 'utf8' });
    // 只结束 node.exe（含 pnpm/corepack 包装的 node），避免误杀恰好占用端口的无关服务。
    return /node\.exe/i.test(output);
  } catch {
    return false;
  }
}

function killProcessTree(pid) {
  if (process.platform === 'win32') {
    execSync(`taskkill /PID ${pid} /T /F`, { stdio: 'ignore' });
  } else {
    try {
      process.kill(Number(pid), 'SIGTERM');
    } catch {
      // 已退出则忽略。
    }
  }
}

let killed = 0;
for (const port of targetPorts) {
  for (const pid of findListenerPidsByPort(port)) {
    if (!isNodeProcess(pid)) {
      console.log(`[dev:stop] port ${port}: PID ${pid} 不是 node 进程，跳过（如确认需要结束请手动处理）`);
      continue;
    }
    try {
      killProcessTree(pid);
      console.log(`[dev:stop] port ${port}: 已结束 PID ${pid}`);
      killed += 1;
    } catch {
      console.error(`[dev:stop] port ${port}: 结束 PID ${pid} 失败`);
    }
  }
}

if (killed === 0) {
  console.log('[dev:stop] 没有发现占用默认端口的开发进程。');
}
