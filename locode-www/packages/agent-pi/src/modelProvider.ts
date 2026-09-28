import type { ModelAdapter, ModelRequest, ModelStreamEvent } from '@shenbi/agent-runtime';

/**
 * Pi's provider boundary implemented on top of Locode's existing model proxy.
 * No provider keys or OAuth state are handled in the browser runtime.
 */
export class PiModelProvider implements ModelAdapter {
  readonly countTokens?: ModelAdapter['countTokens'];
  readonly contextProjection?: ModelAdapter['contextProjection'];

  constructor(private readonly delegate: ModelAdapter) {
    this.countTokens = delegate.countTokens?.bind(delegate);
    if (delegate.contextProjection) {
      this.contextProjection = (request) => delegate.contextProjection!(this.withMetadata(request));
    }
  }

  stream(request: ModelRequest): AsyncIterable<ModelStreamEvent> {
    return this.delegate.stream(this.withMetadata(request));
  }

  private withMetadata(request: ModelRequest): ModelRequest {
    return {
      ...request,
      metadata: {
        ...(request.metadata ?? {}),
        engineId: 'pi',
      },
    };
  }
}
