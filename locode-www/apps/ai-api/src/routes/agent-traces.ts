import { Hono } from 'hono';
import type {
  AppendAgentTraceClientEventRequest,
  CreateAgentTraceSessionRequest,
} from '@shenbi/ai-contracts';
import { agentTraceStore } from '../trace/agent-trace-store.ts';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function getErrorStatus(error: unknown): number | null {
  return typeof error === 'object' &&
    error !== null &&
    typeof (error as { status?: unknown }).status === 'number'
    ? ((error as { status: number }).status)
    : null;
}

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

export function createAgentTraceRoute(): Hono {
  const app = new Hono();

  app.post('/sessions', async (c) => {
    const body = await c.req.json().catch(() => ({}));
    const request = (isRecord(body) ? body : {}) as CreateAgentTraceSessionRequest;
    const result = await agentTraceStore.createSession(request);
    return c.json({
      success: true,
      data: result,
    });
  });

  app.post('/sessions/:id/events', async (c) => {
    const body = await c.req.json().catch(() => null);
    const sessionId = c.req.param('id');
    if (!sessionId) {
      return c.json({
        success: false,
        error: 'session id is required',
      }, 400);
    }
    if (!isRecord(body) || !isRecord(body['event']) || typeof body['event']['kind'] !== 'string' || typeof body['event']['summary'] !== 'string') {
      return c.json({
        success: false,
        error: 'event.kind and event.summary are required',
      }, 400);
    }
    const detail = await agentTraceStore.appendClientEvent(
      sessionId,
      body as unknown as AppendAgentTraceClientEventRequest,
    );
    return c.json({
      success: true,
      data: detail,
    });
  });

  app.get('/sessions', async (c) => {
    const sessions = await agentTraceStore.listSessions();
    return c.json({
      success: true,
      data: sessions,
    });
  });

  app.get('/sessions/:id', async (c) => {
    const sessionId = c.req.param('id');
    const detail = await agentTraceStore.getSession(sessionId);
    if (!detail) {
      return c.json({
        success: false,
        error: 'Trace session not found',
      }, 404);
    }
    return c.json({
      success: true,
      data: detail,
    });
  });

  app.delete('/sessions/:id', async (c) => {
    const sessionId = c.req.param('id');
    if (!sessionId) {
      return c.json({
        success: false,
        error: 'session id is required',
      }, 400);
    }

    try {
      const result = await agentTraceStore.deleteSession(sessionId);
      if (!result.deleted) {
        return c.json({
          success: false,
          error: 'Trace session not found',
        }, 404);
      }
      return c.json({
        success: true,
        data: result,
      });
    } catch (error) {
      const status = getErrorStatus(error);
      if (status === 409) {
        return c.json({
          success: false,
          error: getErrorMessage(error, '删除 trace session 失败'),
        }, 409);
      }
      throw error;
    }
  });

  app.delete('/sessions', async (c) => {
    const result = await agentTraceStore.clearHistory();
    return c.json({
      success: true,
      data: result,
    });
  });

  return app;
}
