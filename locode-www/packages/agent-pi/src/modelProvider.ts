import type { ModelAdapter, ModelRequest, ModelStreamEvent } from '@shenbi/agent-runtime';

/**
 * Pi's provider boundary implemented on top of Locode's existing model proxy.
 * No provider keys or OAuth state are handled in the browser runtime.
 */
export class PiModelProvider implements ModelAdapter {
  constructor(private readonly delegate: ModelAdapter) {}

  stream(request: ModelRequest): AsyncIterable<ModelStreamEvent> {
    return this.delegate.stream({
      ...request,
      metadata: {
        ...(request.metadata ?? {}),
        engineId: 'pi',
      },
    });
  }

  async countTokens(request: { text: string; model?: string }): Promise<number> {
    if (this.delegate.countTokens) {
      return this.delegate.countTokens(request);
    }
    return Math.ceil(request.text.length / 4);
  }
}
