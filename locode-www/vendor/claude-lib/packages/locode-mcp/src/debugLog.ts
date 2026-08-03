export interface LocodeDebugLoggerOptions {
  enabled?: boolean;
  logFile?: string;
}

export interface LocodeDebugLogger {
  readonly enabled: boolean;
  log(event: string, details?: Record<string, unknown>): void;
}

export function createLocodeDebugLogger(options: LocodeDebugLoggerOptions = {}): LocodeDebugLogger {
  const enabled = options.enabled === true || Boolean(options.logFile?.trim());
  const logFile = options.logFile?.trim() || defaultNodeLogFile();

  return {
    enabled,
    log(event: string, details: Record<string, unknown> = {}) {
      if (!enabled) return;
      const line = `${JSON.stringify({
        time: new Date().toISOString(),
        event,
        ...details,
      })}\n`;
      if (isNodeRuntime() && logFile) {
        void appendNodeLogFile(logFile, line).catch((error) => {
          writeStderr(`[locode-mcp] failed to write debug log: ${String(error)}\n`);
        });
      }
      if (options.enabled === true) {
        const message = `[locode-mcp] ${event} ${JSON.stringify(details)}`;
        if (isNodeRuntime()) {
          writeStderr(`${message}\n`);
        } else {
          console.info(message);
        }
      }
    },
  };
}

export function isTruthyEnv(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  return ['1', 'true', 'yes', 'on'].includes(value.trim().toLowerCase());
}

export function summarizeForLog(value: unknown, maxLength = 8000): unknown {
  if (value === undefined || value === null) return value;
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  if (text.length <= maxLength) return value;
  return `${text.slice(0, maxLength)}...<truncated ${text.length - maxLength} chars>`;
}

interface NodeProcessLike {
  versions?: { node?: string };
  env?: Record<string, string | undefined>;
  stderr?: { write?: (text: string) => void };
}

function getNodeProcess(): NodeProcessLike | undefined {
  return (globalThis as { process?: NodeProcessLike }).process;
}

function isNodeRuntime(): boolean {
  return Boolean(getNodeProcess()?.versions?.node);
}

function defaultNodeLogFile(): string | undefined {
  const env = getNodeProcess()?.env;
  const tempDir = env?.TEMP || env?.TMP || env?.TMPDIR;
  if (!tempDir) return undefined;
  const separator = tempDir.includes('\\') ? '\\' : '/';
  return `${tempDir.replace(/[\\/]+$/g, '')}${separator}locode-mcp.log`;
}

async function appendNodeLogFile(logFile: string, line: string): Promise<void> {
  const nodeFsSpecifier = 'node:fs/promises';
  const fs = (await import(/* @vite-ignore */ nodeFsSpecifier)) as {
    appendFile: (path: string, data: string, encoding: string) => Promise<void>;
  };
  await fs.appendFile(logFile, line, 'utf8');
}

function writeStderr(text: string): void {
  const write = getNodeProcess()?.stderr?.write;
  if (typeof write === 'function') {
    write.call(getNodeProcess()?.stderr, text);
  }
}
