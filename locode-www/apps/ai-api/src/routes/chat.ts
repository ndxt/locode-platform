import { Hono } from 'hono';
import { validateChatRequest } from './validate.ts';
import { handleError } from '../middleware/error-handler.ts';
import { logRequest, logger } from '../adapters/logger.ts';
import { writeErrorDump } from '../adapters/debug-dump.ts';
import type { AgentRuntime } from '../runtime/types.ts';
import { agentTraceStore } from '../trace/agent-trace-store.ts';

const HEARTBEAT_INTERVAL_MS = 15_000;

async function recordTraceTurnStart(requestId: string, request: ReturnType<typeof validateChatRequest>) {
  const traceSessionId = request.trace?.traceSessionId;
  if (!traceSessionId) {
    return;
  }
  try {
    await agentTraceStore.startModelTurn(traceSessionId, {
      turnId: request.trace?.turnId || request.trace?.clientCallId || requestId,
      request,
    });
  } catch (error) {
    logger.warn('ai.trace.turn_start_failed', {
      requestId,
      traceSessionId,
      error: error instanceof Error ? error.message : 'unknown',
    });
  }
}

async function recordTraceTurnFinish(
  requestId: string,
  request: ReturnType<typeof validateChatRequest>,
  input: {
    preparedUserMessage?: string;
    responseText?: string;
    providerReasoning?: string;
    providerReasoningUnavailable?: boolean;
    tokensUsed?: {
      input?: number;
      output?: number;
      total?: number;
    };
    durationMs?: number;
    firstTokenLatencyMs?: number;
    error?: string;
    responseRequestId?: string;
  },
) {
  const traceSessionId = request.trace?.traceSessionId;
  if (!traceSessionId) {
    return;
  }
  try {
    await agentTraceStore.finishModelTurn(traceSessionId, {
      turnId: request.trace?.turnId || request.trace?.clientCallId || requestId,
      ...(input.responseRequestId ? { requestId: input.responseRequestId } : {}),
      ...(input.preparedUserMessage ? { preparedUserMessage: input.preparedUserMessage } : {}),
      ...(input.responseText !== undefined ? { responseText: input.responseText } : {}),
      ...(input.providerReasoning !== undefined ? { providerReasoning: input.providerReasoning } : {}),
      ...(input.providerReasoningUnavailable !== undefined
        ? { providerReasoningUnavailable: input.providerReasoningUnavailable }
        : {}),
      ...(input.tokensUsed ? { tokensUsed: input.tokensUsed } : {}),
      ...(input.durationMs !== undefined ? { durationMs: input.durationMs } : {}),
      ...(input.firstTokenLatencyMs !== undefined
        ? { firstTokenLatencyMs: input.firstTokenLatencyMs }
        : {}),
      ...(input.error ? { error: input.error } : {}),
    });
  } catch (error) {
    logger.warn('ai.trace.turn_finish_failed', {
      requestId,
      traceSessionId,
      error: error instanceof Error ? error.message : 'unknown',
    });
  }
}

export function createChatRoute(runtime: AgentRuntime): Hono {
  let activeConnections = 0;
  const app = new Hono();

  app.post('/', async (c) => {
    const requestId = (c.get('requestId' as never) as string | undefined) ?? 'unknown';
    const start = Date.now();

    try {
      const body = await c.req.json().catch(() => null);
      const req = validateChatRequest(body);
      await recordTraceTurnStart(requestId, req);

      if (req.stream) {
        activeConnections++;
        logger.info('ai.chat.sse.active_connections', { count: activeConnections, requestId });
        const encoder = new TextEncoder();
        const stream = new ReadableStream({
          async start(controller) {
            const heartbeat = setInterval(() => {
              try {
                controller.enqueue(encoder.encode(':heartbeat\n\n'));
              } catch {
                clearInterval(heartbeat);
              }
            }, HEARTBEAT_INTERVAL_MS);
            let preparedUserMessage: string | undefined;
            let responseText = '';
            let providerReasoning = '';
            let providerReasoningUnavailable: boolean | undefined;
            let tokensUsed: { input?: number; output?: number; total?: number } | undefined;
            let responseRequestId: string | undefined;
            let firstTokenLatencyMs: number | undefined;

            try {
              for await (const chunk of runtime.chatStream(req)) {
                if (chunk.preparedUserMessage) {
                  preparedUserMessage = chunk.preparedUserMessage;
                }
                if (chunk.providerReasoningDelta) {
                  providerReasoning += chunk.providerReasoningDelta;
                }
                if (chunk.providerReasoning !== undefined) {
                  providerReasoning = chunk.providerReasoning;
                }
                if (chunk.providerReasoningUnavailable !== undefined) {
                  providerReasoningUnavailable = chunk.providerReasoningUnavailable;
                }
                if (chunk.tokensUsed) {
                  tokensUsed = chunk.tokensUsed;
                }
                if (chunk.requestId) {
                  responseRequestId = chunk.requestId;
                }
                if (chunk.delta) {
                  responseText += chunk.delta;
                  firstTokenLatencyMs ??= Date.now() - start;
                }
                controller.enqueue(encoder.encode(`data: ${JSON.stringify(chunk)}\n\n`));
              }
              await recordTraceTurnFinish(requestId, req, {
                ...(preparedUserMessage ? { preparedUserMessage } : {}),
                responseText,
                ...(providerReasoning ? { providerReasoning } : {}),
                ...(providerReasoningUnavailable !== undefined ? { providerReasoningUnavailable } : {}),
                ...(tokensUsed ? { tokensUsed } : {}),
                durationMs: Date.now() - start,
                ...(firstTokenLatencyMs !== undefined ? { firstTokenLatencyMs } : {}),
                ...(responseRequestId ? { responseRequestId } : {}),
              });

              logRequest({
                requestId,
                durationMs: Date.now() - start,
                success: true,
                route: 'POST /api/ai/chat',
              });
            } catch (error) {
              const debugFile = writeErrorDump({
                category: 'stream-error',
                error,
                requestId,
                method: c.req.method,
                path: c.req.path,
                status: 500,
                code: 'CHAT_STREAM_ERROR',
                request: req,
              });
              const errEvent = {
                error: `${error instanceof Error ? error.message : 'Chat stream error'}. Debug file: ${debugFile}`,
              };
              try {
                controller.enqueue(encoder.encode(`data: ${JSON.stringify(errEvent)}\n\n`));
              } catch {
                // stream may already be closed
              }
              await recordTraceTurnFinish(requestId, req, {
                error: error instanceof Error ? error.message : 'Chat stream error',
                durationMs: Date.now() - start,
              });
              logRequest({
                requestId,
                durationMs: Date.now() - start,
                success: false,
                route: 'POST /api/ai/chat',
              });
            } finally {
              clearInterval(heartbeat);
              activeConnections--;
              logger.info('ai.chat.sse.active_connections', { count: activeConnections, requestId });
              controller.close();
            }
          },
        });

        return new Response(stream, {
          headers: {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache',
            Connection: 'keep-alive',
            'x-request-id': requestId,
          },
        });
      }

      const result = await runtime.chat(req);
      await recordTraceTurnFinish(requestId, req, {
        ...(result.preparedUserMessage ? { preparedUserMessage: result.preparedUserMessage } : {}),
        responseText: result.content,
        ...(result.providerReasoning !== undefined ? { providerReasoning: result.providerReasoning } : {}),
        ...(result.providerReasoningUnavailable !== undefined
          ? { providerReasoningUnavailable: result.providerReasoningUnavailable }
          : {}),
        ...(result.tokensUsed ? { tokensUsed: result.tokensUsed } : {}),
        ...(result.durationMs !== undefined ? { durationMs: result.durationMs } : {}),
        ...(result.requestId ? { responseRequestId: result.requestId } : {}),
      });
      logRequest({
        requestId,
        ...(req.model ? { model: req.model } : {}),
        durationMs: Date.now() - start,
        success: true,
        route: 'POST /api/ai/chat',
      });
      return c.json({ success: true, data: result });
    } catch (error) {
      logRequest({
        requestId,
        durationMs: Date.now() - start,
        success: false,
        route: 'POST /api/ai/chat',
      });
      return handleError(error, c);
    }
  });

  return app;
}
