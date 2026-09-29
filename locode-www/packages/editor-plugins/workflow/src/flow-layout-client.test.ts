import { getFlowGraphSignature } from './flow-layout-snapshot';
import { flowDocumentToGraph } from './flow-document';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { requestFlowLayout } from './flow-layout-client';
import { createDefaultFlowDocument } from './flow-document';

class FakeWorker {
  static latest: FakeWorker;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  terminate = vi.fn();
  postMessage = vi.fn();
  constructor() {
    FakeWorker.latest = this;
  }
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
describe('workflow worker lifecycle', () => {
  it('terminates an obsolete layout immediately on abort', async () => {
    vi.stubGlobal('Worker', FakeWorker);
    const controller = new AbortController();
    const pending = requestFlowLayout(createDefaultFlowDocument(), { signal: controller.signal });
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(FakeWorker.latest.terminate).toHaveBeenCalledOnce();
  });
  it('terminates a stalled worker instead of leaving the canvas busy', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('Worker', FakeWorker);
    const pending = requestFlowLayout(createDefaultFlowDocument(), { timeoutMs: 50 });
    const assertion = expect(pending).rejects.toThrow('布局计算超时');
    await vi.advanceTimersByTimeAsync(50);
    await assertion;
    expect(FakeWorker.latest.terminate).toHaveBeenCalledOnce();
  });
  it.each(['inspector', 'undo', 'stage'] as const)(
    'discards a delayed worker after an external %s change',
    async (operation) => {
      vi.stubGlobal('Worker', FakeWorker);
      const document = createDefaultFlowDocument();
      const graph = flowDocumentToGraph(document);
      const signature = getFlowGraphSignature(graph.nodes, graph.edges, graph.stages);
      const commit = vi.fn();
      const pending = requestFlowLayout(document).then((result) => {
        if (signature === getFlowGraphSignature(graph.nodes, graph.edges, graph.stages))
          commit(result);
      });
      if (operation === 'inspector')
        graph.nodes[0]!.data.properties.nodeName = 'Updated while worker runs';
      else if (operation === 'undo') graph.nodes[0]!.position.x -= 16;
      else graph.stages.push({ stageCode: 'new-stage', stageName: 'New stage' });
      FakeWorker.latest.onmessage?.({
        data: { result: { document, quality: {}, version: 'test' } },
      } as MessageEvent);
      await pending;
      expect(commit).not.toHaveBeenCalled();
      expect(FakeWorker.latest.terminate).toHaveBeenCalledOnce();
    },
  );
  it.each(['FLOW_LAYOUT_BUDGET', 'FLOW_LAYOUT_EDGE_NODE', 'FUTURE_BLOCKING_ISSUE'])(
    'rejects %s without applying a returned document',
    async (code) => {
      vi.stubGlobal('Worker', FakeWorker);
      const document = createDefaultFlowDocument();
      const pending = requestFlowLayout(document);
      const assertion = expect(pending).rejects.toThrow('已保留原图');
      FakeWorker.latest.onmessage?.({
        data: {
          result: {
            document,
            quality: { issues: [{ code, severity: 'error', message: '几何校验失败' }] },
            version: 'test',
          },
        },
      } as MessageEvent);
      await assertion;
      expect(FakeWorker.latest.terminate).toHaveBeenCalledOnce();
    },
  );

  it('allows warning-only layouts to be reviewed and adjusted', async () => {
    vi.stubGlobal('Worker', FakeWorker);
    const document = createDefaultFlowDocument();
    const pending = requestFlowLayout(document);
    FakeWorker.latest.onmessage?.({
      data: {
        result: {
          document,
          quality: {
            issues: [
              { code: 'FLOW_LAYOUT_CROSSING', severity: 'warning', message: '仍有连线交叉' },
            ],
          },
          version: 'test',
        },
      },
    } as MessageEvent);
    await expect(pending).resolves.toMatchObject({ document });
  });
});
