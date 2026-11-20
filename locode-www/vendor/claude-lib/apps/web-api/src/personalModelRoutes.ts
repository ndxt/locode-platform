import { bodyLimit } from 'hono/body-limit';
import type { Context, Hono } from 'hono';
import { isStructuredModelError } from '@local/claude-code-agent-runtime/core';
import { createModelAdapter, type ModelAdapter } from '@local/claude-code-agent-runtime/node';
import { LocodeModelConfigError } from './locodeModelConfig.js';
import {
  discoverModels,
  parsePersonalModelTarget,
  testModel,
  validateDiscoveryModel,
} from './modelDiscovery.js';
import { createLocodeIdentityVerifier, RuntimeIdentityError } from './runtimeIdentity.js';
import { createLocodeScopeAuthorizer, RuntimeScopeError } from './runtimeScope.js';

type Operation = 'discover' | 'test' | 'stream';
type ModelRequest = Parameters<ModelAdapter['stream']>[0];

interface Options {
  authenticate: ReturnType<typeof createLocodeIdentityVerifier>;
  authorizeScope: ReturnType<typeof createLocodeScopeAuthorizer>;
  allowedOrigins(): string | undefined;
}

type PersonalModelBody = {
  userCode?: unknown;
  connection?: unknown;
  model?: unknown;
  request?: ModelRequest;
};

export function registerPersonalModelRoutes(app: Hono, options: Options) {
  for (const operation of ['discover', 'test', 'stream'] as const) {
    app.post(
      `/api/agent/model/personal/${operation}`,
      bodyLimit({ maxSize: operation === 'stream' ? 16 * 1024 * 1024 : 8192 }),
      (context) => handlePersonalModel(context, operation, options),
    );
  }
}

async function handlePersonalModel(context: Context, operation: Operation, options: Options) {
  context.header('Cache-Control', 'no-store');
  const signal = context.req.raw.signal;
  const headers = context.req.raw.headers;
  try {
    const applicationId = context.req.query('applicationId')?.trim();
    if (!applicationId || applicationId.length > 128 || /\p{Cc}/u.test(applicationId)) {
      throw new RuntimeScopeError(400);
    }
    const { userId } = await options.authenticate(headers);
    const body = await context.req.json<PersonalModelBody>().catch(() => null);
    if (body?.userCode !== userId) throw new RuntimeScopeError(403);
    await options.authorizeScope({ applicationId, userId, manage: true, headers, signal });
    const connection = parsePersonalModelTarget(body.connection, options.allowedOrigins());
    if (operation === 'discover')
      return context.json(await discoverModels(connection.target, signal));
    const model = validateDiscoveryModel(operation === 'stream' ? body.request?.model : body.model);
    if (operation === 'test')
      return context.json(await testModel(connection.target, model, signal));
    if (
      !body.request ||
      !Array.isArray(body.request.messages) ||
      !Array.isArray(body.request.tools)
    ) {
      throw new LocodeModelConfigError('LLM_DISCOVERY_INVALID', 'Invalid personal model request.');
    }

    // Deliberately omit server tracing and provider debug sinks for routes carrying personal keys.
    const adapter = createModelAdapter({
      provider: connection.provider,
      baseURL: connection.baseURL,
      apiFormat: connection.apiFormat,
      apiKey: connection.apiKey,
      model,
      redirect: 'error',
      maxRetries: 0,
      debug: false,
      debugRaw: false,
    });
    const request = { ...body.request, model };
    delete request.trace;
    return context.body(streamPersonalModel(adapter, request, signal), 200, {
      'content-type': 'application/x-ndjson; charset=utf-8',
      'x-accel-buffering': 'no',
    });
  } catch (failure) {
    if (failure instanceof RuntimeIdentityError || failure instanceof RuntimeScopeError) {
      return context.json({ code: 'LLM_CONFIG_FORBIDDEN', error: failure.message }, failure.status);
    }
    if (failure instanceof LocodeModelConfigError) {
      return context.json({ code: failure.code, error: failure.message }, 422);
    }
    return context.json(
      { code: 'LLM_DISCOVERY_UNREACHABLE', error: 'Personal model is unavailable.' },
      502,
    );
  }
}

function streamPersonalModel(
  adapter: ReturnType<typeof createModelAdapter>,
  request: ModelRequest,
  requestSignal: AbortSignal,
): ReadableStream<Uint8Array> {
  const controller = new AbortController();
  const signal = AbortSignal.any([requestSignal, controller.signal]);
  const encoder = new TextEncoder();
  return new ReadableStream({
    async start(stream) {
      const write = (event: unknown) =>
        stream.enqueue(encoder.encode(JSON.stringify(event) + '\n'));
      try {
        for await (const event of adapter.stream({ ...request, signal })) {
          if (signal.aborted) break;
          if (event.type === 'error') {
            write(publicModelError(event.error));
            return;
          }
          write(event);
          if (event.type === 'message_stop') return;
        }
        if (!signal.aborted) write(publicModelError(undefined));
      } catch {
        if (!signal.aborted) write(publicModelError(undefined));
      } finally {
        if (!controller.signal.aborted) stream.close();
      }
    },
    cancel() {
      controller.abort();
    },
  });
}

function publicModelError(error: unknown) {
  const structured = isStructuredModelError(error) ? error : undefined;
  const status = structured?.details?.status;
  const auth = status === 401 || status === 403;
  const longPrompt = structured?.code === 'prompt_too_long';
  const reason = auth
    ? 'The provider rejected the personal key or model access. Check the key in model settings.'
    : longPrompt
      ? 'The request exceeds the personal model context window.'
      : status === 429
        ? 'The personal provider is rate limiting requests.'
        : 'The personal model request failed. Test the model in model settings and retry.';
  return {
    type: 'error',
    error: {
      code: auth
        ? 'LLM_DISCOVERY_AUTH'
        : longPrompt
          ? 'prompt_too_long'
          : 'PERSONAL_MODEL_UNAVAILABLE',
      message: reason,
      source: 'model',
      retryable: false,
    },
  };
}
