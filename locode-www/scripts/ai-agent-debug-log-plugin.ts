import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';

const ENDPOINT = '/__shenbi_ai_agent_debug_log';
const MAX_BODY_BYTES = 25 * 1024 * 1024;

interface DevServerLike {
  middlewares: {
    use(
      route: string,
      handler: (request: IncomingMessage, response: ServerResponse) => void | Promise<void>,
    ): void;
  };
}

interface VitePluginLike {
  name: string;
  apply: 'serve';
  configureServer(server: DevServerLike): void;
}

function sendJson(response: ServerResponse, statusCode: number, body: Record<string, unknown>) {
  response.statusCode = statusCode;
  response.setHeader('Content-Type', 'application/json; charset=utf-8');
  response.end(JSON.stringify(body));
}

async function readRequestBody(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  let totalBytes = 0;

  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buffer.byteLength;
    if (totalBytes > MAX_BODY_BYTES) {
      throw new Error('Debug log payload is too large');
    }
    chunks.push(buffer);
  }

  return Buffer.concat(chunks).toString('utf8');
}

function sanitizeLogName(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  if (!/^ai-agent-turn-[a-zA-Z0-9.-]+\.json$/.test(trimmed)) {
    return null;
  }
  return path.basename(trimmed);
}

export function aiAgentDebugLogPlugin(outputDir: string): VitePluginLike {
  return {
    name: 'shenbi-ai-agent-debug-log',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(ENDPOINT, async (request, response) => {
        if (request.method !== 'POST') {
          sendJson(response, 405, { ok: false, error: 'Method not allowed' });
          return;
        }

        try {
          const body = JSON.parse(await readRequestBody(request)) as {
            name?: unknown;
            log?: unknown;
          };
          const logName = sanitizeLogName(body.name);
          if (!logName || !body.log || typeof body.log !== 'object') {
            sendJson(response, 400, { ok: false, error: 'Invalid debug log payload' });
            return;
          }

          await mkdir(outputDir, { recursive: true });
          const targetPath = path.join(outputDir, logName);
          await writeFile(targetPath, JSON.stringify(body.log, null, 2), 'utf8');
          sendJson(response, 200, { ok: true, path: targetPath });
        } catch (error) {
          sendJson(response, 500, {
            ok: false,
            error: error instanceof Error ? error.message : 'Failed to write debug log',
          });
        }
      });
    },
  };
}
